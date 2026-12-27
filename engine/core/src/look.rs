//! Reading looks from other software: .cube files, also called LUTs. A 3D look says what
//! every mix of red, green and blue becomes; a 1D one treats each of them by itself. People
//! get these files from all over, so nothing in them is taken for granted.

use std::fmt::Write;

/// Entries in a row of a 1D and of a 3D look.
const MOST_1D: usize = 65536;
const MOST_3D: usize = 129;
/// Wider than a graphics card surely takes in one row, so longer 1D looks are thinned.
const LONGEST: usize = 1024;

type Color = [f64; 3];

#[derive(Debug)]
pub struct Look {
    /// The same look opened twice has the same one.
    pub id: String,
    /// Entries across red, green and blue; [n, 1, 1] for a 1D look.
    pub size: [usize; 3],
    /// Red, green and blue in 16 bits, lowest first, red moving fastest.
    pub colors: Vec<u8>,
}

/// The look in a file, or in plain words what is wrong with it.
pub fn read(file: &[u8]) -> Result<Look, &'static str> {
    let table = Table::read(&String::from_utf8_lossy(file));
    let (n, flat) = table.checked()?;
    let (size, rows) = table.over_whole_range(n, flat);
    Ok(packed(size, &rows))
}

/// What is said in a file.
struct Table {
    size_1d: Option<f64>,
    size_3d: Option<f64>,
    low: Color,
    high: Color,
    rows: Vec<Color>,
    /// There are more rows than any look has.
    more: bool,
}

impl Table {
    fn read(text: &str) -> Table {
        let mut t =
            Table { size_1d: None, size_3d: None, low: [0.0; 3], high: [1.0; 3], rows: Vec::new(), more: false };
        for line in text.trim_start_matches('\u{feff}').lines() {
            let mut words = line.split_whitespace();
            let Some(word) = words.next().filter(|w| !w.starts_with('#')) else {
                continue;
            };
            let mut number = || words.next().and_then(|w| w.parse().ok()).unwrap_or(f64::NAN);
            match word.to_ascii_uppercase().as_str() {
                "LUT_1D_SIZE" => t.size_1d = Some(number()),
                "LUT_3D_SIZE" => t.size_3d = Some(number()),
                "LUT_1D_INPUT_RANGE" | "LUT_3D_INPUT_RANGE" => [t.low, t.high] = [number(), number()].map(|v| [v; 3]),
                "DOMAIN_MIN" => t.low = [number(), number(), number()],
                "DOMAIN_MAX" => t.high = [number(), number(), number()],
                _ if word.starts_with(|c: char| c.is_ascii_digit() || "-+.".contains(c)) => {
                    let row = [word.parse().unwrap_or(f64::NAN), number(), number()];
                    if t.rows.len() < MOST_3D.pow(3) {
                        t.rows.push(row);
                    } else {
                        t.more = true;
                    }
                }
                _ => {}
            }
        }
        t
    }

    /// Entries in a row, and whether it is a 1D look, if all is as it should be.
    fn checked(&self) -> Result<(usize, bool), &'static str> {
        let (said, most, flat) = match (self.size_1d, self.size_3d) {
            (Some(_), Some(_)) => return Err("This look has two tables in one file, which Oberon Pro can't read yet."),
            (Some(n), None) => (n, MOST_1D, true),
            (None, Some(n)) => (n, MOST_3D, false),
            (None, None) => return Err("This isn't a .cube look file."),
        };
        if said.fract() != 0.0 || !(2.0..=most as f64).contains(&said) {
            return Err("This isn't a .cube look file.");
        }
        let n = said as usize;
        if self.more || self.rows.len() != if flat { n } else { n.pow(3) } {
            return Err("This look file is damaged: some of it is missing.");
        }
        let sound = |c: &Color| c.iter().all(|v| v.is_finite());
        let wide = (0..3).all(|i| self.low[i] < self.high[i]);
        if !wide || !sound(&self.low) || !sound(&self.high) || !self.rows.iter().all(sound) {
            return Err("This look file is damaged: some of it makes no sense.");
        }
        Ok((n, flat))
    }

    /// The look for inputs from 0 to 1, whatever range its file was made for.
    fn over_whole_range(self, n: usize, flat: bool) -> ([usize; 3], Vec<Color>) {
        let plain = self.low == [0.0; 3] && self.high == [1.0; 3];
        let steps = if flat { n.min(LONGEST) } else { n };
        let size = if flat { [steps, 1, 1] } else { [n; 3] };
        if plain && steps == n {
            return (size, self.rows);
        }
        let along = |v: f64, ch: usize| (v - self.low[ch]) / (self.high[ch] - self.low[ch]) * (n - 1) as f64;
        let color = |i: usize| -> Color {
            if flat {
                let v = i as f64 / (steps - 1) as f64;
                return std::array::from_fn(|ch| between(&self.rows, [n, 1, 1], [along(v, ch), 0.0, 0.0])[ch]);
            }
            let at = [i % n, i / n % n, i / n / n];
            between(&self.rows, size, std::array::from_fn(|ch| along(at[ch] as f64 / (n - 1) as f64, ch)))
        };
        (size, (0..size.iter().product()).map(color).collect())
    }
}

/// The color at a place between the entries of a table.
fn between(rows: &[Color], size: [usize; 3], at: Color) -> Color {
    let at: Color = std::array::from_fn(|i| at[i].clamp(0.0, (size[i] - 1) as f64));
    let mut sum = [0.0; 3];
    for corner in 0..8 {
        let mut share = 1.0;
        let [i, j, k] = std::array::from_fn(|axis| {
            let base = at[axis].floor();
            let up = corner >> axis & 1;
            share *= if up == 1 { at[axis] - base } else { 1.0 - (at[axis] - base) };
            base as usize + up
        });
        if share > 0.0 {
            let row = rows[i + size[0] * (j + size[1] * k)];
            (0..3).for_each(|ch| sum[ch] += row[ch] * share);
        }
    }
    sum
}

fn packed(size: [usize; 3], rows: &[Color]) -> Look {
    let level = |v: &f64| (v.clamp(0.0, 1.0) * 65535.0 + 0.5).floor() as u16;
    let colors: Vec<u8> = rows.iter().flatten().flat_map(|v| level(v).to_le_bytes()).collect();
    let sum = colors.iter().fold(0x811c_9dc5u32, |sum, b| (sum ^ u32::from(*b)).wrapping_mul(0x0100_0193));
    let mut id = String::new();
    let [w, h, d] = size;
    let _ = write!(id, "{sum:x}-{w}x{h}x{d}");
    Look { id, size, colors }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn levels(look: &Look) -> Vec<f64> {
        look.colors.as_chunks().0.iter().map(|b| f64::from(u16::from_le_bytes(*b)) / 65535.0).collect()
    }

    #[test]
    fn a_1d_look_is_read_and_a_long_one_is_thinned() {
        let look =
            read(b"\xef\xbb\xbfTITLE \"One\"\r\n# mine\r\nLUT_1D_SIZE 3\r\n0 0 0\r\n.2 5e-1 +.9\r\n1 1 7\r\n").unwrap();
        assert_eq!(look.size, [3, 1, 1]);
        for (is, was) in levels(&look).iter().zip([0.0, 0.0, 0.0, 0.2, 0.5, 0.9, 1.0, 1.0, 1.0]) {
            assert!((is - was).abs() < 1e-4);
        }
        let rows: String = (0..4096).map(|i| format!("{0} {0} {0}\n", f64::from(i) / 4095.0)).collect();
        let long = read(format!("lut_1d_size 4096\n{rows}").as_bytes()).unwrap();
        assert_eq!(long.size, [LONGEST, 1, 1]);
        assert!((levels(&long)[3 * 512] - 512.0 / 1023.0).abs() < 1e-4);
    }

    #[test]
    fn a_look_for_another_range_is_brought_to_0_to_1() {
        let rows: String = (0..8).map(|i| format!("{} {} {}\n", i % 2 * 2, i / 2 % 2 * 2, i / 4 * 2)).collect();
        let look = read(format!("LUT_3D_SIZE 2\nDOMAIN_MAX 2 2 2\n{rows}").as_bytes()).unwrap();
        assert_eq!((look.size, levels(&look)[3], levels(&look)[4]), ([2; 3], 1.0, 0.0));
    }

    #[test]
    fn what_is_wrong_is_said() {
        let wrong = |text: &str| read(text.as_bytes()).unwrap_err();
        for text in
            ["", "hello", "LUT_3D_SIZE", "LUT_3D_SIZE 1", "LUT_3D_SIZE 1e99", "LUT_1D_SIZE 2.5", "LUT_3D_SIZE nan"]
        {
            assert!(wrong(text).contains("isn't a .cube"), "{text}");
        }
        assert!(wrong("LUT_1D_SIZE 2\nLUT_3D_SIZE 2").contains("two tables"));
        for rows in ["0 0 0", "0 0 0\n1 1 1\n1 1 1"] {
            assert!(wrong(&format!("LUT_1D_SIZE 2\n{rows}")).contains("missing"));
        }
        for text in [
            "0 0 0\n1 x 1",
            "0 0 0\n1 1",
            "0 0 0\n1e999 1 1",
            "0 0 0\n1 1 1\nDOMAIN_MAX 0 1 1",
            "0 0 0\n1 1 1\nDOMAIN_MIN",
        ] {
            assert!(wrong(&format!("LUT_1D_SIZE 2\n{text}")).contains("no sense"), "{text}");
        }
    }

    #[test]
    fn any_damage_is_survived() {
        let mut seed = 3u64;
        let mut next = |most: usize| {
            seed = seed * 16807 % 2147483647;
            seed as usize % most
        };
        let good = b"LUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 2 1\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n";
        for _ in 0..20_000 {
            let mut b = good[..1 + next(good.len())].to_vec();
            for _ in 0..next(5) {
                let at = next(b.len());
                b[at] = [b'9', b'-', b'e', b'\n', b' ', next(256) as u8][next(6)];
            }
            if let Ok(look) = read(&b) {
                assert_eq!(look.colors.len(), look.size.iter().product::<usize>() * 6);
            }
        }
    }
}
