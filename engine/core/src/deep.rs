//! Pictures with more than 8 bits a color, as 10-bit cameras record them. FFmpeg deals
//! in whole numbers of 16 bits and the window in 16-bit floats ("halves", 0 to 1).
//!
//! FFmpeg's scaler is a little off at this depth: colors made from ordinary video come
//! out 1/256 too dark, and video made from them as much too bright. Both are put right
//! here; tests/deep.rs notices if a later FFmpeg no longer needs it.

use std::sync::LazyLock;

/// FFmpeg's name for the pixels it hands over or takes: 8 or 16 bits a color.
pub fn pixel_format(deep: bool) -> &'static str {
    if deep {
        "rgba64le"
    } else {
        "rgba"
    }
}

pub fn bytes_per_pixel(deep: bool) -> usize {
    if deep {
        8
    } else {
        4
    }
}

const MOST: f64 = 65535.0;
const SCALER_OFF: f64 = 256.0 / 255.0;
/// Full for see-through video too, whose 10 bits don't quite reach the top of 16.
const OPAQUE: u16 = 1023 << 6;
const ONE: u16 = 0x3c00;

type Table = LazyLock<Vec<u16>>;
static EXACT: Table = LazyLock::new(|| halves(1.0));
static LIFTED: Table = LazyLock::new(|| halves(SCALER_OFF));
static BACK: Table = LazyLock::new(|| {
    let whole = |bits| (from_half(bits).clamp(0.0, 1.0) / SCALER_OFF * MOST).round() as u16;
    (0..=u16::MAX).map(whole).collect()
});

fn halves(times: f64) -> Vec<u16> {
    (0..=u16::MAX).map(|v| to_half((f64::from(v) / MOST * times).min(1.0))).collect()
}

/// The half nearest to `v`, from 0 to 1.
fn to_half(v: f64) -> u16 {
    // Below this, halves are evenly spaced.
    let small = 2f64.powi(-14);
    if v < small {
        return (v * 2f64.powi(24)).round() as u16;
    }
    let power = v.log2().floor();
    let part = ((v / power.exp2() - 1.0) * 1024.0).round() as u16;
    // A part rounded up to 1024 carries over into the power, as it should.
    (((power + 15.0) as u16) << 10) + part
}

fn from_half(bits: u16) -> f64 {
    let (power, part) = (i32::from(bits >> 10 & 31), f64::from(bits & 1023));
    let size = if power == 0 { part * 2f64.powi(-24) } else { (1.0 + part / 1024.0) * 2f64.powi(power - 15) };
    match bits {
        0x7c01..=0x7fff => 0.0, // not a number
        0x8000.. => 0.0,        // below zero
        _ => size,
    }
}

/// Turns FFmpeg's pixels into halves, in place. `full_range`: the file's brightness
/// runs over every value, which the scaler gets right.
pub fn to_window(pixels: &mut [u8], full_range: bool) {
    let colors = if full_range { &EXACT } else { &LIFTED };
    for p in pixels.as_chunks_mut::<8>().0 {
        for c in p[..6].as_chunks_mut::<2>().0 {
            *c = colors[usize::from(u16::from_le_bytes(*c))].to_le_bytes();
        }
        let alpha = u16::from_le_bytes([p[6], p[7]]);
        let alpha = if alpha >= OPAQUE { ONE } else { EXACT[usize::from(alpha)] };
        p[6..].copy_from_slice(&alpha.to_le_bytes());
    }
}

/// An 8-bit color as the window's halves.
pub fn window_pixel(color: [u8; 4]) -> [u8; 8] {
    let mut pixel = [0; 8];
    for (to, c) in pixel.as_chunks_mut::<2>().0.iter_mut().zip(color) {
        *to = EXACT[usize::from(c) * 257].to_le_bytes();
    }
    pixel
}

/// Turns the window's halves into what FFmpeg makes the right video from.
pub fn from_window(pixels: &[u8], out: &mut Vec<u8>) {
    out.clear();
    out.extend(pixels.as_chunks::<2>().0.iter().flat_map(|c| BACK[usize::from(u16::from_le_bytes(*c))].to_le_bytes()));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn halves_there_and_back() {
        for (v, bits) in [(0.0, 0), (1.0, ONE), (0.5, 0x3800), (0.75, 0x3a00), (2f64.powi(-24), 1)] {
            assert_eq!(to_half(v), bits);
            assert_eq!(from_half(bits), v);
        }
        for v in 0..=1023 {
            let exact = f64::from(v) / 1023.0;
            assert!((from_half(to_half(exact)) - exact).abs() < 0.00025, "{v}");
        }
        assert_eq!(from_half(0xbc00), 0.0, "below zero");
        assert_eq!(from_half(0x7e00), 0.0, "not a number");
    }

    #[test]
    fn full_stays_full() {
        let mut white = [255, 254, 255, 254, 255, 254, 192, 255]; // 255/256, and 10-bit opaque
        to_window(&mut white, false);
        assert_eq!(white, [0, 0x3c, 0, 0x3c, 0, 0x3c, 0, 0x3c]);
    }
}
