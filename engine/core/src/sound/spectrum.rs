//! Sound taken apart into its pitches, changed, and put together again. Pieces of `SPECTRUM`
//! samples overlap by three quarters, so what comes out is exactly that many samples late.

use super::keep::{Keep, Kept};
use super::{frames, frames_mut, RATE};
use std::f64::consts::PI;
use std::sync::OnceLock;

/// The app knows this number too: the `delay` of effects made with it (src/app/fx/sound.js).
pub const SPECTRUM: usize = 2048;
pub const HOP: usize = SPECTRUM / 4;
pub const HALF: usize = SPECTRUM / 2;
/// How many pitches there are.
pub const PITCHES: usize = HALF + 1;

/// A number for each pitch.
pub type Curve = [f64; PITCHES];

pub fn pitch_of(k: usize) -> f64 {
    k as f64 * RATE / SPECTRUM as f64
}

/// What every transform needs, worked out once.
struct Plan {
    /// Rises and falls smoothly; used both ways, the overlapping pieces add up to 2.
    window: [f64; SPECTRUM],
    /// The turns of each round but the first two, one round after the other, as cosine and sine.
    turns: Vec<(Vec<f64>, Vec<f64>)>,
    swaps: Vec<(usize, usize)>,
}

fn plan() -> &'static Plan {
    static PLAN: OnceLock<Plan> = OnceLock::new();
    PLAN.get_or_init(|| {
        let bits = SPECTRUM.trailing_zeros();
        let round = |r: u32| {
            let half = 1usize << r;
            let turn = |k: usize| 2.0 * PI * (k * (HALF / half)) as f64 / SPECTRUM as f64;
            ((0..half).map(|k| turn(k).cos()).collect(), (0..half).map(|k| turn(k).sin()).collect())
        };
        let swap = |i: usize| (i, i.reverse_bits() >> (usize::BITS - bits));
        Plan {
            window: std::array::from_fn(|i| (PI * i as f64 / SPECTRUM as f64).sin()),
            turns: (2..bits).map(round).collect(),
            swaps: (0..SPECTRUM).map(swap).filter(|(i, j)| i < j).collect(),
        }
    })
}

/// One piece of sound or its pitches: left and right go through one transform, as its real
/// and imaginary halves.
pub struct Piece {
    pub re: [f64; SPECTRUM],
    pub im: [f64; SPECTRUM],
}

impl Default for Piece {
    fn default() -> Self {
        Piece { re: [0.0; SPECTRUM], im: [0.0; SPECTRUM] }
    }
}

impl Piece {
    /// Stereo sound of `SPECTRUM` sample frames, fading in and out, as its pitches.
    pub fn hear(&mut self, s: &[f32]) {
        let window = &plan().window;
        for (i, q) in frames(s).iter().take(SPECTRUM).enumerate() {
            self.re[i] = q[0] as f64 * window[i];
            self.im[i] = q[1] as f64 * window[i];
        }
        self.transform(1.0);
    }

    /// Fourier transform in place; way 1 there, -1 back (not divided by the length).
    fn transform(&mut self, way: f64) {
        let plan = plan();
        for &(i, j) in &plan.swaps {
            self.re.swap(i, j);
            self.im.swap(i, j);
        }
        self.first_two_rounds(way);
        for (cos, sin) in &plan.turns {
            let half = cos.len();
            for (re, im) in self.re.chunks_exact_mut(2 * half).zip(self.im.chunks_exact_mut(2 * half)) {
                let (ra, rb) = re.split_at_mut(half);
                let (ia, ib) = im.split_at_mut(half);
                let ends = ra.iter_mut().zip(rb).zip(ia.iter_mut().zip(ib));
                for (((ra, rb), (ia, ib)), (c, s)) in ends.zip(cos.iter().zip(sin)) {
                    let s = -way * s;
                    let x = *rb * c - *ib * s;
                    let y = *rb * s + *ib * c;
                    *rb = *ra - x;
                    *ib = *ia - y;
                    *ra += x;
                    *ia += y;
                }
            }
        }
    }

    /// These only turn by quarters, which needs no sums.
    fn first_two_rounds(&mut self, way: f64) {
        for (re, im) in self.re.as_chunks_mut::<4>().0.iter_mut().zip(self.im.as_chunks_mut::<4>().0) {
            let ([a, b, c, d], [e, f, g, h]) = (*re, *im);
            let (x, y) = ([a + b, a - b, c + d, way * (c - d)], [e + f, e - f, g + h, way * (g - h)]);
            *re = [x[0] + x[2], x[1] + y[3], x[0] - x[2], x[1] - y[3]];
            *im = [y[0] + y[2], y[1] - x[3], y[0] - y[2], y[1] + x[3]];
        }
    }

    /// How strong each pitch is, both ears together.
    pub fn powers(&self, power: &mut Curve) {
        // Makes a tone at full volume in both ears measure 1.
        let unit = 2.0 * (SPECTRUM as f64 / PI).powi(2) * 2.0;
        let (re, im) = (&self.re, &self.im);
        for (k, power) in power.iter_mut().enumerate() {
            let m = (SPECTRUM - k) % SPECTRUM;
            *power = (re[k] * re[k] + im[k] * im[k] + re[m] * re[m] + im[m] * im[m]) / unit;
        }
    }

    fn scale(&mut self, gain: &Curve) {
        for k in 0..SPECTRUM {
            let g = gain[if k <= HALF { k } else { SPECTRUM - k }];
            self.re[k] *= g;
            self.im[k] *= g;
        }
    }
}

/// The strongest each pitch is in any of the pieces of stereo sound that `s` is made of.
pub fn strongest(s: &[f32]) -> Vec<f64> {
    let (mut piece, mut power) = (Piece::default(), [0.0; PITCHES]);
    let mut most = vec![0.0; PITCHES];
    for part in s.as_chunks::<{ 2 * SPECTRUM }>().0 {
        piece.hear(part);
        piece.powers(&mut power);
        most.iter_mut().zip(&power).for_each(|(m, p)| *m = p.max(*m));
    }
    most
}

/// Runs sound through changing gains.
#[derive(Default)]
pub struct SpectrumRun {
    heard: Vec<f32>, // the last SPECTRUM sample frames, going round
    out: Vec<f64>,   // what comes out next, going round with them
    at: usize,
    fresh: usize,
    piece: Box<Piece>,
}

impl SpectrumRun {
    /// `gains(power, gain, i)` is called for every piece, once sample frame i of `s` has
    /// completed it, and says how much of each pitch stays. The gains start at 1.
    pub fn run(&mut self, s: &mut [f32], mut gains: impl FnMut(&Curve, &mut Curve, usize)) {
        self.heard.resize(2 * SPECTRUM, 0.0);
        self.out.resize(2 * SPECTRUM, 0.0);
        for (i, q) in frames_mut(s).iter_mut().enumerate() {
            for (ch, v) in q.iter_mut().enumerate() {
                let at = 2 * self.at + ch;
                self.heard[at] = std::mem::replace(v, self.out[at] as f32);
                self.out[at] = 0.0;
            }
            self.at = (self.at + 1) % SPECTRUM;
            self.fresh += 1;
            if self.fresh == HOP {
                self.fresh = 0;
                self.next_piece(|power, gain| gains(power, gain, i));
            }
        }
    }

    fn next_piece(&mut self, gains: impl FnOnce(&Curve, &mut Curve)) {
        let (mut power, mut gain) = ([0.0; PITCHES], [1.0; PITCHES]);
        let window = &plan().window;
        let piece = &mut self.piece;
        let (end, start) = self.heard.split_at(2 * self.at);
        for (j, q) in frames(start).iter().chain(frames(end)).enumerate() {
            piece.re[j] = q[0] as f64 * window[j];
            piece.im[j] = q[1] as f64 * window[j];
        }
        piece.transform(1.0);
        piece.powers(&mut power);
        gains(&power, &mut gain);
        piece.scale(&gain);
        piece.transform(-1.0);
        let (end, start) = self.out.split_at_mut(2 * self.at);
        for (j, q) in frames_mut(start).iter_mut().chain(frames_mut(end)).enumerate() {
            let w = window[j] / (2.0 * SPECTRUM as f64);
            q[0] += piece.re[j] * w;
            q[1] += piece.im[j] * w;
        }
    }
}

impl Kept for SpectrumRun {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.heard);
        k.one(&mut self.out);
        k.one(&mut self.at);
        k.one(&mut self.fresh);
    }
}

// ---------- A noise's sound, in few numbers ----------

pub const BANDS: usize = 48;
const LOWEST: f64 = 40.0; // Hz; the bands go from here up, each a little wider

fn band_of(k: usize) -> f64 {
    let along = (pitch_of(k).max(1.0) / LOWEST).ln() / (RATE / 2.0 / LOWEST).ln();
    (along * (BANDS - 1) as f64).max(0.0)
}

/// Averages powers into bands, in dB.
pub fn to_bands(power: &Curve) -> Vec<f64> {
    let places: Vec<f64> = (0..PITCHES).map(band_of).collect();
    let mut bands = vec![0.0; BANDS];
    // The lowest bands are narrower than one pitch step: they take the next one up.
    let mut above = 0.0;
    for b in (0..BANDS).rev() {
        let (mut sum, mut n) = (0.0, 0.0);
        for k in 1..PITCHES {
            let near = (1.0 - (places[k] - b as f64).abs()).max(0.0);
            sum += power[k] * near;
            n += near;
        }
        if n > 0.0 {
            above = 10.0 * (sum / n + 1e-14).log10();
        }
        bands[b] = (above * 10.0 + 0.5).floor() / 10.0;
    }
    bands
}

/// Spreads `BANDS` bands out over every pitch again.
pub fn from_bands(bands: &[f64]) -> Curve {
    std::array::from_fn(|k| {
        let place = band_of(k);
        let b = (place as usize).min(BANDS - 2);
        let db = bands[b] + (bands[b + 1] - bands[b]) * (place - b as f64);
        10f64.powf(db / 10.0)
    })
}
