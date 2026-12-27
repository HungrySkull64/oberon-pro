//! Finding how far recordings of the same moment are out of step, as when each person in
//! a podcast has a microphone and there are cameras too. It goes by how their sound rises
//! and falls, and then by the sound itself.

/// Seconds they can be apart.
const REACH: f64 = 600.0;
/// Seconds of the one that are looked for in all of the other.
const PART: f64 = 600.0;
/// How alike they must be, and how much more than anywhere else.
const SURE: f64 = 0.45;
const CLEAR: f64 = 0.15;
/// dB below the voice, where a room is.
const FLOOR: f64 = -50.0;
/// Numbers a second for the first, rough comparison.
const COARSE: f64 = 20.0;
/// How alike two pieces of sound must be to say anything.
const SAME_SOUND: f64 = 0.2;

/// One recording. Times are in seconds.
pub struct Layer {
    /// How loud it is, so many times a second, from the time everything is counted from.
    pub peaks: Vec<f32>,
    /// How loud its own voice is.
    pub loud: f64,
    /// Where it lies.
    pub from: f64,
    pub to: f64,
    /// Two on the same track are never lined up with each other.
    pub track: String,
}

/// How much a recording has to move, in seconds.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Step {
    pub by: f64,
    /// False: nothing says so, and it stays where it was put.
    pub sure: bool,
    /// The place in the list of the one it went by.
    pub beside: Option<usize>,
}

/// How much each layer has to move, in order. Each goes by the longest it surely shares
/// sound with among those in step already; the longest of all stays. Layers that share
/// none, as when everyone was recorded at home, stay where they were put.
pub fn line_up(layers: &[Layer], per_second: f64) -> Vec<Step> {
    let mut steps: Vec<Option<Step>> = vec![None; layers.len()];
    let mut order: Vec<usize> = (0..layers.len()).collect();
    let length = |i: usize| layers[i].to - layers[i].from;
    order.sort_by(|&i, &j| length(j).total_cmp(&length(i)));
    if let Some(&longest) = order.first() {
        steps[longest] = Some(Step { by: 0.0, sure: true, beside: None });
    }
    let mut more = true;
    while more {
        more = false;
        for &i in &order {
            if steps[i].is_some() {
                continue;
            }
            steps[i] = order.iter().find_map(|&j| {
                let beside = steps[j].filter(|_| layers[i].track != layers[j].track)?;
                let step = step_between(&layers[j], &layers[i], per_second)?;
                Some(Step { by: beside.by + step, sure: true, beside: Some(j) })
            });
            more |= steps[i].is_some();
        }
    }
    steps.into_iter().map(|s| s.unwrap_or(Step { by: 0.0, sure: false, beside: None })).collect()
}

/// How many seconds later than now `b` should start to be in step with `a`, or None if
/// their sounds don't say.
fn step_between(a: &Layer, b: &Layer, per_second: f64) -> Option<f64> {
    let (from, to) = ((a.from - b.to) * COARSE, (a.to - b.from) * COARSE);
    let shorter = (a.to - a.from).min(b.to - b.from);
    let rough = best_lag(
        &Row::levels(a, per_second, COARSE),
        &Row::levels(b, per_second, COARSE).middle(COARSE),
        (from.max(-REACH * COARSE), to.min(REACH * COARSE)),
        20f64.min(0.5 * shorter) * COARSE,
    )?;
    if rough.like < SURE || rough.like - rough.next < CLEAR {
        return None;
    }
    let about = round(rough.lag as f64 / COARSE * per_second) as f64;
    let near = 0.15 * per_second;
    let [x, y] = [a, b].map(|l| Row::levels(l, per_second, per_second));
    let fine = best_lag(&x, &y, (about - near, about + near), per_second)?;
    Some(fine.lag as f64 / per_second)
}

/// The same with the sound itself, for two pieces of interleaved stereo that should start
/// together: how many seconds later `y` should be. It is off by `reach` at most.
pub fn step_in_sound(x: &[f32], y: &[f32], rate: f64, reach: f64) -> Option<f64> {
    const EVERY: usize = 4;
    let mono = |s: &[f32]| Row {
        at: 0,
        v: s.as_chunks::<{ EVERY * 2 }>().0.iter().map(|p| p.iter().sum::<f32>() / p.len() as f32).collect(),
    };
    let every = EVERY as f64;
    let steps = round(reach * rate / every) as f64;
    let found = best_lag(&mono(x), &mono(y), (-steps, steps), rate / every)?;
    (found.like.abs() > SAME_SOUND).then_some(found.lag as f64 * every / rate)
}

/// To the nearest whole number, halves up.
fn round(v: f64) -> i64 {
    (v + 0.5).floor() as i64
}

// ---------- Rows of numbers ----------

/// Numbers in time, the first of them at step `at`.
struct Row {
    at: i64,
    v: Vec<f32>,
}

impl Row {
    /// How a layer's loudness (in dB) jumps about the usual of that moment, `rate` times a
    /// second. A voice does so alike in every microphone, however softly the farther ones
    /// hear it.
    fn levels(l: &Layer, per_second: f64, rate: f64) -> Row {
        let step = per_second / rate;
        let at = round(l.from * rate);
        // No further than its sound goes, whatever a project says.
        let known = (l.peaks.len() as f64 / step).ceil() as i64;
        let count = (l.to * rate).floor().min(known as f64) as i64 - at;
        let count = count.max(0);
        let db: Vec<f32> = (at..at + count)
            .map(|i| {
                let first = round(i as f64 * step);
                let peak = |k| usize::try_from(first + k).ok().and_then(|n| l.peaks.get(n));
                let sum: f64 = (0..step.ceil() as i64).filter_map(peak).map(|p| f64::from(*p)).sum();
                (20.0 * (sum / step / l.loud + 1e-6).log10()).max(FLOOR) as f32
            })
            .collect();
        let usual = around_each(&db, round(rate / 2.0) as usize);
        Row { at, v: db.iter().zip(usual).map(|(x, u)| x - u).collect() }
    }

    /// The middle of a long one, so that hours of sound don't take long to compare.
    fn middle(mut self, rate: f64) -> Row {
        let skip = ((self.v.len() as f64 - PART * rate) / 2.0).floor().max(0.0) as usize;
        self.v.truncate(self.v.len() - skip);
        self.v.drain(..skip);
        Row { at: self.at + skip as i64, v: self.v }
    }
}

/// The mean of each and its `near` neighbours on both sides.
fn around_each(v: &[f32], near: usize) -> Vec<f32> {
    let mut sums = vec![0.0; v.len() + 1];
    for (i, x) in v.iter().enumerate() {
        sums[i + 1] = sums[i] + f64::from(*x);
    }
    let mean = |i: usize| {
        let (a, b) = (i.saturating_sub(near), v.len().min(i + near + 1));
        ((sums[b] - sums[a]) / (b - a) as f64) as f32
    };
    (0..v.len()).map(mean).collect()
}

/// `next`: how alike they are at the best place that isn't near this one.
struct Lag {
    lag: i64,
    like: f64,
    next: f64,
}

/// The number of steps `y` has to move, within `range`, to be most like `x`. They must
/// share `least` steps.
fn best_lag(x: &Row, y: &Row, range: (f64, f64), least: f64) -> Option<Lag> {
    let lags = range.0.ceil() as i64..=range.1.floor() as i64;
    let tried: Vec<(i64, f64)> = lags.filter_map(|lag| Some((lag, like_at(x, y, lag, least)?))).collect();
    let (lag, like) = tried.iter().copied().reduce(|a, b| if b.1 > a.1 { b } else { a })?;
    let far = tried.iter().filter(|t| (t.0 - lag).abs() > 15);
    Some(Lag { lag, like, next: far.fold(0.0, |most, t| most.max(t.1)) })
}

/// How alike they are with `y` moved by `lag`: 1 is the same.
fn like_at(x: &Row, y: &Row, lag: i64, least: f64) -> Option<f64> {
    let from = x.at.max(y.at + lag);
    let to = (x.at + x.v.len() as i64).min(y.at + lag + y.v.len() as i64);
    if to <= from || ((to - from) as f64) < least {
        return None;
    }
    let part = |at: i64| (from - at) as usize..(to - at) as usize;
    let (p, q) = (&x.v[part(x.at)], &y.v[part(y.at + lag)]);
    let [xx, yy, xy] = products(p, q);
    Some(if xx > 0.0 && yy > 0.0 { xy / (xx * yy).sqrt() } else { 0.0 })
}

/// The sums of p times p, q times q and p times q. Eight at a time, which the processor
/// can do side by side.
pub(crate) fn products<T: Copy + Into<f64>>(p: &[T], q: &[T]) -> [f64; 3] {
    const LANES: usize = 8;
    let mut sums = [[0f64; LANES]; 3];
    let mut add = |p: &[T], q: &[T]| {
        for (i, (a, b)) in p.iter().zip(q).enumerate() {
            let (a, b): (f64, f64) = ((*a).into(), (*b).into());
            sums[0][i] += a * a;
            sums[1][i] += b * b;
            sums[2][i] += a * b;
        }
    };
    let (ps, p_rest) = p.as_chunks::<LANES>();
    let (qs, q_rest) = q.as_chunks::<LANES>();
    for (p, q) in ps.iter().zip(qs) {
        add(p, q);
    }
    add(p_rest, q_rest);
    sums.map(|lanes| lanes.iter().sum())
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: f64 = 100.0;

    /// The same uneven row of numbers from 0 to 1 every time.
    fn numbers(mut seed: u64) -> impl FnMut() -> f32 {
        move || {
            seed = seed * 16807 % 2147483647;
            seed as f32 / 2147483647.0
        }
    }

    /// A minute of someone talking, heard `late` steps later on this track.
    fn talk(voice: u64, late: usize, track: &str) -> Layer {
        let mut next = numbers(voice);
        let mut peaks = vec![0.002; late];
        while peaks.len() < late + 6000 {
            let loud = 0.25 + 0.5 * next();
            peaks.extend(vec![loud; 8 + (next() * 14.0) as usize]);
            peaks.extend(vec![0.002; 3 + (next() * 12.0) as usize]);
        }
        let to = peaks.len() as f64 / RATE;
        Layer { peaks, loud: 0.7, from: 0.0, to, track: track.into() }
    }

    #[test]
    fn finds_how_late_each_one_is() {
        // The last one is the longest, so the others go by it.
        let steps = line_up(&[talk(7, 0, "A1"), talk(7, 124, "A2"), talk(7, 400, "A3")], RATE);
        assert_eq!(steps[2], Step { by: 0.0, sure: true, beside: None });
        assert_eq!(steps[0], Step { by: 4.0, sure: true, beside: Some(2) });
        assert_eq!(steps[1], Step { by: 2.76, sure: true, beside: Some(2) });
    }

    #[test]
    fn a_part_of_a_longer_one_is_found_where_it_belongs() {
        let whole = talk(7, 0, "A1");
        let peaks = [vec![0.0; 1000], whole.peaks[3000..5000].to_vec()].concat();
        let part = Layer { peaks, loud: 0.7, from: 10.0, to: 30.0, track: "A2".into() };
        assert_eq!(line_up(&[whole, part], RATE)[1].by, 20.0);
    }

    #[test]
    fn stays_where_it_is_when_nothing_says_otherwise() {
        let stays = Step { by: 0.0, sure: false, beside: None };
        assert_eq!(line_up(&[talk(7, 200, "A1"), talk(8, 0, "A2")], RATE)[1], stays, "another talk");
        assert_eq!(line_up(&[talk(7, 200, "A1"), talk(7, 0, "A1")], RATE)[1], stays, "the same track");
        let empty = Layer { peaks: vec![], loud: 1e-5, from: 3.0, to: 3.0, track: "A2".into() };
        assert_eq!(line_up(&[talk(7, 0, "A1"), empty], RATE)[1], stays, "nothing in it");
        assert!(line_up(&[], RATE).is_empty());
    }

    #[test]
    fn a_layer_said_to_be_endless_takes_no_more_room_than_its_sound() {
        let endless = Layer { peaks: vec![0.5; 100], loud: 0.7, from: 0.0, to: 1e15, track: "A1".into() };
        assert_eq!(Row::levels(&endless, RATE, 20.0).v.len(), 20);
    }

    #[test]
    fn sound_itself_says_the_last_of_it() {
        let mut next = numbers(3);
        let noise: Vec<f32> = (0..24_000).map(|_| next() - 0.5).collect();
        let smooth: Vec<f32> = noise.windows(5).map(|w| w.iter().sum::<f32>() / 5.0).collect();
        let stereo = |from: usize| smooth[from..from + 16_000].iter().flat_map(|x| [*x, *x]).collect::<Vec<_>>();
        assert_eq!(step_in_sound(&stereo(100), &stereo(180), 8000.0, 0.03), Some(0.01));
        assert_eq!(step_in_sound(&stereo(100), &[0.0; 32_000], 8000.0, 0.03), None, "silence");
        assert_eq!(step_in_sound(&stereo(100), &[], 8000.0, 0.03), None, "no sound");
    }
}
