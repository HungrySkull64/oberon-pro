//! Setting the Color Wheels by sums: to balance a picture, or to make it feel like another.
//! It tries settings on a few hundred of the picture's pixels, as the shader would, and
//! keeps what brings them nearer. src/app/color/match.js gets the pictures.

/// Red, green and blue, 0 to 1.
type Color = [f64; 3];

/// The wheels' settings, in the order of `KEYS`.
pub type Wheels = [f64; 11];
/// What they are called in src/app/fx/effects/grade.js.
pub const KEYS: [&str; 11] = ["alL", "mdL", "shL", "hlL", "shX", "shY", "mdX", "mdY", "hlX", "hlY", "saturation"];
const SATURATION: usize = 10;

fn light([r, g, b]: Color) -> f64 {
    0.2126 * r + 0.7152 * g + 0.0722 * b
}

/// Where a color lies between blue and yellow, and between red and cyan, each -0.5 to 0.5.
fn place(c: Color) -> [f64; 2] {
    let l = light(c);
    [(c[2] - l) / 1.8556, (c[0] - l) / 1.5748]
}

/// The Color Wheels' shader (src/app/fx/effects/grade.js) for one pixel; keep the two alike.
fn turned(color: Color, wheels: &Wheels) -> Color {
    let [al_l, md_l, sh_l, hl_l, sh_x, sh_y, md_x, md_y, hl_x, hl_y, saturation] = *wheels;
    let gain = (al_l / 100.0 * 1.5).exp2();
    let power = (-md_l / 100.0 * 1.2).exp2();
    let c = color.map(|v| (v * gain).powf(power));
    let l = light(c).clamp(0.0, 1.0);
    let (lo, hi) = ((1.0 - l) * (1.0 - l), l * l);
    let mid = 1.0 - lo - hi;
    let x = sh_x * lo + md_x * mid + hl_x * hi;
    let y = sh_y * lo + md_y * mid + hl_y * hi;
    let tint = [1.5748 * y, -0.1873 * x - 0.4681 * y, 1.8556 * x];
    let lift = |ch: usize| c[ch] * (1.0 + hl_l / 100.0 * 0.32 * hi) + sh_l / 100.0 * 0.3 * lo + tint[ch] * 0.0022;
    let c: Color = std::array::from_fn(lift);
    let grey = light(c);
    c.map(|v| (grey + (v - grey) * (1.0 + saturation / 100.0)).clamp(0.0, 1.0))
}

/// Pixels that some pictures are judged by.
const MOST: usize = 700;

/// Pixels spread evenly over some pictures (red, green, blue and alpha in bytes), leaving out
/// what lies around them. Darkest first.
fn pick(pictures: &[&[u8]]) -> Vec<Color> {
    let shown = |[r, g, b, a]: &&[u8; 4]| *a > 127 && [*r, *g, *b] != [0; 3];
    let all: Vec<&[u8; 4]> = pictures.iter().flat_map(|px| px.as_chunks().0).filter(shown).collect();
    let step = (all.len() as f64 / MOST as f64).max(1.0);
    let color = |i: usize| {
        let [r, g, b, _] = *all[(i as f64 * step) as usize];
        [r, g, b].map(|v| f64::from(v) / 255.0)
    };
    let mut some: Vec<Color> = (0..all.len().min(MOST)).map(color).collect();
    some.sort_by(|a, b| light(*a).total_cmp(&light(*b)));
    some
}

// ---------- How a picture feels ----------

/// How bright the pixels this far up the ranks are.
const LIGHTS: [f64; 5] = [0.03, 0.2, 0.5, 0.8, 0.97];
/// The darkest, middle and brightest third have their own color.
const PARTS: usize = 3;

#[derive(Clone, Copy, Debug)]
struct Feel {
    lights: [f64; 5],
    colors: [[f64; 2]; PARTS],
    /// How strong the colors are, if that matters.
    strong: Option<f64>,
}

impl Feel {
    /// `pixels` stay in the order they had before any change, so the same ones are compared.
    /// `counts` says which give the color; there is at least one pixel.
    fn of(pixels: &[Color], counts: impl Fn(usize) -> bool) -> Feel {
        let n = pixels.len();
        let lights = LIGHTS.map(|part| {
            let from = ((part * n as f64) as usize).saturating_sub(8);
            let some = &pixels[from..n.min(from + 17)];
            some.iter().map(|c| light(*c)).sum::<f64>() / some.len() as f64
        });
        let mut sums = [[0.0; 3]; PARTS];
        let mut strong = 0.0;
        for (i, c) in pixels.iter().enumerate() {
            let [x, y] = place(*c);
            strong += x.hypot(y);
            if counts(i) {
                let sum = &mut sums[i * PARTS / n];
                *sum = [sum[0] + x, sum[1] + y, sum[2] + 1.0];
            }
        }
        let colors = sums.map(|[x, y, many]| [x, y].map(|v| v / f64::max(many, 1.0)));
        Feel { lights, colors, strong: Some(strong / n as f64) }
    }

    fn apart(&self, other: &Feel) -> f64 {
        let far = |x: f64, y: f64, weight: f64| weight * (x - y) * (x - y);
        let strong = self.strong.zip(other.strong).map_or(0.0, |(x, y)| far(x, y, 2.0));
        let lights: f64 = self.lights.iter().zip(other.lights).map(|(x, y)| far(*x, y, 1.0)).sum();
        let colors: f64 =
            self.colors.iter().flatten().zip(other.colors.iter().flatten()).map(|(x, y)| far(*x, *y, 6.0)).sum();
        strong + lights + colors
    }
}

// ---------- Finding the settings ----------

/// How much nearer a setting must bring it to be worth moving from 0.
const CARE: f64 = 2e-7;
const FURTHEST: f64 = 100.0;

/// The settings that bring `pixels` nearest to `target`, moving only the first `keys` of them.
fn fit(pixels: &[Color], target: &Feel, counts: impl Fn(usize) -> bool, keys: usize) -> Wheels {
    let mut now = Vec::with_capacity(pixels.len());
    let mut score = |wheels: &Wheels| {
        now.clear();
        now.extend(pixels.iter().map(|c| turned(*c, wheels)));
        Feel::of(&now, &counts).apart(target) + wheels.iter().map(|v| v * v).sum::<f64>() * CARE
    };
    let mut wheels = [0.0; 11];
    let mut best = score(&wheels);
    for step in [32.0, 16.0, 8.0, 4.0, 2.0, 1.0] {
        for _ in 0..4 {
            let before = best;
            for k in 0..keys {
                let was = wheels[k];
                for v in [was + step, was - step].into_iter().filter(|v| v.abs() <= FURTHEST) {
                    wheels[k] = v;
                    let now = score(&wheels);
                    if now < best {
                        best = now;
                        break;
                    }
                    wheels[k] = was;
                }
            }
            if before - best < before * 0.01 {
                break;
            }
        }
    }
    wheels
}

/// The wheels that make these pictures feel like the others. None if either shows nothing.
pub fn matched(pictures: &[&[u8]], others: &[&[u8]]) -> Option<Wheels> {
    let (pixels, others) = (pick(pictures), pick(others));
    if pixels.is_empty() || others.is_empty() {
        return None;
    }
    Some(fit(&pixels, &Feel::of(&others, |_| true), |_| true, KEYS.len()))
}

/// Some of the tint stays, as a warm evening shouldn't turn cold.
const TINT_LEFT: f64 = 0.3;
/// What is meant to be grey can only be guessed: the least colorful part of each third.
const GREYS: f64 = 0.35;

/// The wheels that make greys grey, and spread the light from near black to near white. None
/// if the pictures show nothing.
pub fn balanced(pictures: &[&[u8]]) -> Option<Wheels> {
    let pixels = pick(pictures);
    let n = pixels.len();
    if n == 0 {
        return None;
    }
    let strength: Vec<f64> = pixels.iter().map(|c| place(*c)).map(|[x, y]| x.hypot(y)).collect();
    let limits: [f64; PARTS] = std::array::from_fn(|i| {
        let mut part = strength[i * n / PARTS..(i + 1) * n / PARTS].to_vec();
        part.sort_by(f64::total_cmp);
        part.get((part.len() as f64 * GREYS) as usize).copied().unwrap_or(0.0)
    });
    let greys = |i: usize| strength[i] <= limits[i * PARTS / n];
    let Feel { lights, colors, .. } = Feel::of(&pixels, greys);
    let [dark, _, middle, _, bright] = lights;
    let (low, high) = (dark.clamp(0.02, 0.06), bright.max(0.9));
    let wide = (bright - dark).max(0.05);
    let lit = lights.map(|v| low + (v - dark) / wide * (high - low));
    // A middle that is very dark or bright is brought some of the way.
    let nudge = (middle.clamp(0.32, 0.6) - lit[2]) * 0.6;
    let share = [0.0, 0.7, 1.0, 0.7, 0.0];
    let target = Feel {
        lights: std::array::from_fn(|i| lit[i] + nudge * share[i]),
        colors: colors.map(|c| c.map(|v| v * TINT_LEFT)),
        strong: None,
    };
    Some(fit(&pixels, &target, greys, SATURATION))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A made-up scene: a grey ramp with some skin, sky and leaves in it.
    fn scene() -> Vec<Color> {
        let tints = [[1.0; 3], [1.0; 3], [1.15, 0.95, 0.8], [0.8, 0.98, 1.2], [0.85, 1.08, 0.7]];
        let mut seed = 7u64;
        let color = |i: usize| {
            seed = seed * 16807 % 2147483647;
            tints[i % 5].map(|v: f64| (v * (0.06 + 0.86 * seed as f64 / 2147483647.0)).min(1.0))
        };
        (0..700).map(color).collect()
    }

    /// The scene through these wheels, as a picture.
    fn seen(set: &[(&str, f64)]) -> Vec<u8> {
        let mut wheels = [0.0; 11];
        for (key, v) in set {
            wheels[KEYS.iter().position(|k| k == key).unwrap()] = *v;
        }
        let bytes = |c: Color| turned(c, &wheels).map(|v| (v * 255.0).round() as u8);
        scene().into_iter().map(bytes).flat_map(|[r, g, b]| [r, g, b, 255]).collect()
    }

    fn feel(picture: &[u8], wheels: &Wheels) -> Feel {
        Feel::of(&pick(&[picture]).into_iter().map(|c| turned(c, wheels)).collect::<Vec<_>>(), |_| true)
    }

    #[test]
    fn settings_at_rest_leave_a_color_alone() {
        for (is, was) in turned([0.2, 0.5, 0.7], &[0.0; 11]).iter().zip([0.2, 0.5, 0.7]) {
            assert!((is - was).abs() < 1e-9);
        }
    }

    #[test]
    fn a_clip_shot_too_dark_warm_and_pale_is_matched_to_its_neighbour() {
        let other = seen(&[]);
        let like = feel(&other, &[0.0; 11]);
        for off in [
            &[("alL", -45.0), ("mdX", -40.0), ("mdY", 15.0), ("saturation", -30.0)][..],
            &[("alL", 25.0), ("hlX", 45.0), ("shY", -35.0)],
            &[("mdL", -50.0), ("saturation", 40.0)],
        ] {
            let wrong = seen(off);
            let wheels = matched(&[&wrong], &[&other]).unwrap();
            let [was, is] = [[0.0; 11], wheels].map(|w| feel(&wrong, &w).apart(&like));
            assert!(is < was / 12.0, "{was} to {is}");
        }
        let same = matched(&[&other], &[&other]).unwrap();
        assert!(same.iter().all(|v| v.abs() <= 2.0), "one that already matches is left alone");
    }

    #[test]
    fn balancing_makes_greys_grey_and_spreads_the_light() {
        let wrong = seen(&[("alL", -40.0), ("mdX", -45.0), ("mdY", 20.0), ("shX", -30.0), ("hlX", -40.0)]);
        let wheels = balanced(&[&wrong]).unwrap();
        let [was, is] = [[0.0; 11], wheels].map(|w| feel(&wrong, &w));
        let tint = |f: &Feel| f.colors.iter().map(|[x, y]| x.hypot(*y)).sum::<f64>();
        assert!(tint(&is) < tint(&was) * 0.8 && is.lights[4] > 0.82);
        assert_eq!(wheels[SATURATION], 0.0);
    }

    #[test]
    fn what_lies_around_a_picture_is_not_counted() {
        assert_eq!(pick(&[&[0, 0, 0, 255, 9, 9, 9, 0, 200, 100, 50, 255]]).len(), 1);
        assert!(balanced(&[&[0; 400]]).is_none() && matched(&[&[255; 40]], &[]).is_none());
        for few in 1usize..5 {
            assert!(balanced(&[&vec![200; few * 4]]).is_some());
        }
    }
}
