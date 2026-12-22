"""Makes the model that finds and follows a subject (src/main/subject*.js) from EdgeTAM.

Only needed to make models/subject/ again; the app and its build never run it.

    git clone https://github.com/facebookresearch/EdgeTAM
    pip install torch torchvision timm hydra-core iopath onnx onnxscript onnxruntime
    python scripts/subject-model/convert.py EdgeTAM models/subject

It writes three graphs, each with fixed sizes so graphics cards run them well:

    look    a picture -> what is in it (three sizes of features)
    pick    features + clicks, and optionally the outline so far -> outline, memory, pointer
    follow  features + memories of other frames -> outline, memory, pointer

An outline is 256 x 256 numbers over the whole picture: above 0 is the subject.
"""

import sys
from pathlib import Path

import numpy as np
import onnx
import torch
import torch.nn.functional as F
from onnx import numpy_helper

SIZE = 1024  # the picture's side
MEMORIES = 7  # frames remembered at once
TOKENS = 512  # numbers of 64 kept for each
POINTERS = 16
FAR = -1024.0  # what the model gives where there is no subject


def load(source):
    sys.path.insert(0, str(source))
    import timm
    from hydra import compose, initialize_config_dir
    from hydra.core.global_hydra import GlobalHydra
    from hydra.utils import instantiate
    from sam2.modeling.backbones import timm as backbone

    # Its weights come with EdgeTAM's own; don't fetch them.
    backbone.create_model = lambda *a, **k: timm.create_model(*a, **{**k, "pretrained": False})
    GlobalHydra.instance().clear()  # sam2 points it at its own folder
    with initialize_config_dir(config_dir=str(source / "sam2" / "configs"), version_base=None):
        config = compose(config_name="edgetam")
    model = instantiate(config.model, _recursive_=True)
    state = torch.load(source / "checkpoints" / "edgetam.pt", map_location="cpu", weights_only=True)
    model.load_state_dict(state["model"])
    model.eval()
    model.image_encoder.trunk.body = timm.utils.model.reparameterize_model(model.image_encoder.trunk.body)
    return model


def turned(x, by):
    """Turns pairs of numbers in x by the angles `by` (cos, sin), which is how places are marked."""
    a, b = x[..., 0::2], x[..., 1::2]
    cos, sin = by
    return torch.stack((a * cos - b * sin, a * sin + b * cos), dim=-1).flatten(-2)


def places(side, step, shift):
    """The (cos, sin) that `turned` wants for side x side places, `step` apart from `shift` on."""
    speeds = 1 / (10000.0 ** (torch.arange(0, 256, 4).float() / 256))
    at = torch.arange(side * side).float()
    x, y = (at % side) * step + shift, (at // side) * step + shift
    angles = torch.cat([torch.outer(x, speeds), torch.outer(y, speeds)], -1)
    return angles.cos(), angles.sin()


def halved(x):
    """The mean of every 2 x 2 of the 64 x 64 places in x."""
    grid = x.transpose(1, 2).reshape(1, 256, 64, 64)
    return F.avg_pool2d(grid, 2).flatten(2).transpose(1, 2)


def attend(q, k, v, mask=None):
    score = q @ k.transpose(-1, -2) / q.shape[-1] ** 0.5
    if mask is not None:
        score = score + mask
    return score.softmax(-1) @ v


class Look(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model
        self.register_buffer("mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1) * 255)
        self.register_buffer("std", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1) * 255)

    def forward(self, picture):  # 1 x SIZE x SIZE x 3, 0..255
        x = (picture.permute(0, 3, 1, 2).float() - self.mean) / self.std
        fine, middle, coarse = self.model.forward_image(x)["backbone_fpn"][:3]
        return fine, middle, coarse


class Heads(torch.nn.Module):
    """What picking and following share: outlines from features, and memories from outlines."""

    def __init__(self, model):
        super().__init__()
        self.model = model
        self.register_buffer("grid", model.sam_prompt_encoder.get_dense_pe().detach())

    def outlines(self, features, fine, middle, sparse, dense):
        """All four outlines, how good each says it is, its token, and whether it is there at all."""
        decoder = self.model.sam_mask_decoder
        return decoder.predict_masks(
            image_embeddings=features,
            image_pe=self.grid,
            sparse_prompt_embeddings=sparse,
            dense_prompt_embeddings=dense,
            repeat_image=False,
            high_res_features=[fine, middle],
        )

    def no_dense(self):
        return self.model.sam_prompt_encoder.no_mask_embed.weight.reshape(1, -1, 1, 1).expand(1, -1, 64, 64)

    def pointer(self, token, there):
        pointer = self.model.obj_ptr_proj(token)
        return there * pointer + (1 - there) * self.model.no_obj_ptr

    def remember(self, coarse, outline, crisp):
        large = F.interpolate(outline, size=(SIZE, SIZE), mode="bilinear", align_corners=False)
        solid = (large > 0).float() if crisp else large.sigmoid()
        out = self.model.memory_encoder(coarse, solid * 20.0 - 10.0, skip_mask_sigmoid=True)
        memory, _ = self.model.spatial_perceiver(out["vision_features"], out["vision_pos_enc"][0])
        return memory


class Pick(Heads):
    def forward(self, fine, middle, coarse, points, labels, outline, has_outline):
        # points: 1 x N x 2 in 0..SIZE. labels: 1 x N; 1 add, 0 leave out, 2 and 3 a box's corners.
        prompt = self.model.sam_prompt_encoder
        places = torch.cat([points + 0.5, torch.zeros(1, 1, 2)], 1) / SIZE
        kinds = torch.cat([labels, -torch.ones(1, 1)], 1).unsqueeze(-1)
        sparse = prompt.pe_layer._pe_encoding(places) * (kinds >= 0)
        sparse = sparse + (kinds == -1) * prompt.not_a_point_embed.weight
        for i in range(4):
            sparse = sparse + (kinds == i) * prompt.point_embeddings[i].weight
        given = prompt.mask_downscaling(outline.clamp(-32, 32))
        dense = has_outline * given + (1 - has_outline) * self.no_dense()
        features = coarse + self.model.no_mem_embed.reshape(1, -1, 1, 1)
        masks, good, tokens, there = self.outlines(features, fine, middle, sparse, dense)
        tokens = tokens.expand(1, 4, -1) if tokens.shape[1] == 1 else tokens
        # One click can mean a part or the whole, so all outlines are given: the app chooses.
        pointers = self.model.obj_ptr_proj(tokens)
        return masks, good, pointers, there


class Remember(Heads):
    def forward(self, coarse, outline):
        return self.remember(coarse, outline, True)


class Follow(Heads):
    def __init__(self, model):
        super().__init__(model)
        attention = model.memory_attention
        cross = attention.layers[0].cross_attn_image
        for name, cis in (("q", cross.freqs_cis_q), ("k", cross.freqs_cis_k)):
            self.register_buffer(f"{name}_cos", cis.real.clone())
            self.register_buffer(f"{name}_sin", cis.imag.clone())
        # Between the four places that `halved` makes one of.
        for name, value in zip(("half_cos", "half_sin"), places(32, 2, 0.5)):
            self.register_buffer(name, value)
        with torch.no_grad():
            self.register_buffer("place", model.image_encoder.neck.position_encoding(torch.zeros(1, 256, 64, 64)))
            flat = model.spatial_perceiver.position_encoding(torch.zeros(1, 64, 16, 16))
        flat = flat.flatten(2).transpose(1, 2)
        self.register_buffer("memory_place", torch.cat([torch.zeros(1, 256, 64), flat], 1))

    def self_attention(self, layer, x):
        # Every place looks at a quarter of the places, each the mean of four: a quarter of the
        # work, for outlines that are the same to within a hundredth.
        y, a = layer.norm1(x), layer.self_attn
        q = turned(a.q_proj(y), (self.q_cos, self.q_sin))
        k = turned(halved(a.k_proj(y)), (self.half_cos, self.half_sin))
        return x + a.out_proj(attend(q, k, halved(a.v_proj(y))))

    def cross_attention(self, layer, x, memory, place, mask):
        a = layer.cross_attn_image
        q = turned(a.q_proj(layer.norm2(x)), (self.q_cos, self.q_sin))
        k = a.k_proj(memory + place)
        frames = k[:, : MEMORIES * TOKENS].reshape(MEMORIES, 2, TOKENS // 2, -1)
        flat = turned(frames[:, 1], (self.k_cos, self.k_sin))
        frames = torch.stack([frames[:, 0], flat], 1).reshape(1, MEMORIES * TOKENS, -1)
        k = torch.cat([frames, k[:, MEMORIES * TOKENS :]], 1)
        return x + a.out_proj(attend(q, k, a.v_proj(memory), mask))

    def recall(self, coarse, memories, ages, used, pointers, pointers_used):
        model = self.model
        when = model.maskmem_tpos_enc.reshape(MEMORIES, 1, 64)[ages]
        place = (self.memory_place + when).reshape(1, -1, 64)
        memory = torch.cat([memories.reshape(1, -1, 64), pointers.reshape(1, -1, 64)], 1)
        place = torch.cat([place, torch.zeros(1, POINTERS * 4, 64)], 1)
        on = torch.cat([used.repeat_interleave(TOKENS), pointers_used.repeat_interleave(4)])
        mask = ((1 - on) * -1e4).reshape(1, 1, -1)
        x = (coarse + 0.1 * self.place).flatten(2).transpose(1, 2)
        for layer in model.memory_attention.layers:
            x = self.self_attention(layer, x)
            x = self.cross_attention(layer, x, memory, place, mask)
            x = x + layer.linear2(layer.activation(layer.linear1(layer.norm3(x))))
        return model.memory_attention.norm(x).transpose(1, 2).reshape(1, 256, 64, 64)

    def forward(self, fine, middle, coarse, memories, ages, used, pointers, pointers_used):
        features = self.recall(coarse, memories, ages, used, pointers, pointers_used)
        prompt = self.model.sam_prompt_encoder
        sparse = prompt.not_a_point_embed.weight.reshape(1, 1, -1).expand(1, 2, -1)
        masks, good, tokens, score = self.outlines(features, fine, middle, sparse, self.no_dense())
        best = good[:, 1:].argmax(1) + 1
        there = (score > 0).float()
        outline = torch.index_select(masks, 1, best)
        outline = there.reshape(1, 1, 1, 1) * outline + (1 - there.reshape(1, 1, 1, 1)) * FAR
        token = torch.index_select(tokens, 1, best)[:, 0]
        return outline, self.remember(coarse, outline, False), self.pointer(token, there), score


def halve(path):
    """Keeps the numbers at half precision, which halves the file. They are widened again on loading."""
    model = onnx.load(path)
    nodes = []
    for i, x in enumerate(list(model.graph.initializer)):
        values = numpy_helper.to_array(x)
        if values.dtype != np.float32 or values.size < 256:
            continue
        name = x.name
        small = numpy_helper.from_array(np.clip(values, -65504, 65504).astype(np.float16), f"{name}_half")
        model.graph.initializer.remove(x)
        model.graph.initializer.append(small)
        nodes.append(onnx.helper.make_node("Cast", [f"{name}_half"], [name], to=onnx.TensorProto.FLOAT, name=f"widen_{i}"))
    for node in reversed(nodes):
        model.graph.node.insert(0, node)
    onnx.checker.check_model(model)
    onnx.save(model, path)


def save(module, inputs, names, outputs, path, dynamic=None):
    torch.onnx.export(
        module, inputs, str(path), input_names=names, output_names=outputs, opset_version=17,
        dynamic_axes=dynamic, do_constant_folding=True, dynamo=False,
    )
    halve(path)
    print(path.name, round(path.stat().st_size / 1e6, 1), "MB")


@torch.no_grad()
def main(source, out):
    out.mkdir(parents=True, exist_ok=True)
    model = load(source.resolve())
    features = [torch.zeros(1, 32, 256, 256), torch.zeros(1, 64, 128, 128), torch.zeros(1, 256, 64, 64)]
    names = ["fine", "middle", "coarse"]
    save(Look(model), (torch.zeros(1, SIZE, SIZE, 3, dtype=torch.uint8),), ["picture"], names, out / "look.onnx")
    clicks = (torch.zeros(1, 2, 2), torch.ones(1, 2), torch.zeros(1, 1, 256, 256), torch.zeros(1))
    save(
        Pick(model), (*features, *clicks), [*names, "points", "labels", "outline", "has_outline"],
        ["outlines", "good", "pointers", "there"], out / "pick.onnx",
        {"points": {1: "clicks"}, "labels": {1: "clicks"}},
    )
    save(Remember(model), (features[2], torch.zeros(1, 1, 256, 256)), ["coarse", "outline"], ["memory"], out / "remember.onnx")
    bank = (
        torch.zeros(1, MEMORIES, TOKENS, 64), torch.arange(MEMORIES), torch.ones(MEMORIES),
        torch.zeros(1, POINTERS, 256), torch.ones(POINTERS),
    )
    save(
        Follow(model), (*features, *bank), [*names, "memories", "ages", "used", "pointers", "pointers_used"],
        ["outline", "memory", "pointer", "there"], out / "follow.onnx",
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
