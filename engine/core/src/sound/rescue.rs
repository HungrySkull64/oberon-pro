//! Effects that make a voice better: one that rescues a whole bad recording, one that polishes a
//! good one, and one that keeps it equally loud.

use super::clean::{Cleaner, Want};
use super::filter::{shape, Filter, Kind};
use super::keep::{Keep, Kept};
use super::level::{Leveler, Leveling, Limiter, SoftS, LIMITER_WAIT};
use super::line::Line;
use super::repair::{is_flipped, noise_wanted, Hum, LowCut};
use super::{db_gain, frames_mut, glide_over, At, Effect, Params, RATE};

// ---------- Rescue Recording ----------

/// Fixes a bad recording all at once.
pub struct Rescue {
    hum: Hum,
    cleaner: Cleaner,
    wait: Line,
    cut: LowCut,
    clear: ClearVoice,
    soft: SoftS,
    ride: Ride,
    limiter: Limiter,
}

impl Default for Rescue {
    fn default() -> Self {
        Rescue {
            hum: Hum::default(),
            cleaner: Cleaner::default(),
            wait: Line::new(LIMITER_WAIT + 1),
            cut: LowCut::default(),
            clear: ClearVoice::default(),
            soft: SoftS::default(),
            ride: Ride::default(),
            limiter: Limiter::default(),
        }
    }
}

impl Effect for Rescue {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let flip = is_flipped(p);
        let hum = p.word("hum").parse().unwrap_or(0.0);
        if hum > 0.0 && !flip {
            self.hum.take_out(s, hum, 10.0, 30.0, 3.0);
        }
        let [wind, reach, echo, tail] = ["wind", "reach", "echo", "tail"].map(|name| p.num(name));
        self.cleaner.run(s, &Want { wind, reach, echo, tail, ..noise_wanted(p, p.num("noise")) });
        if flip {
            // As late as it would be otherwise.
            self.wait.hold_back(s);
            return;
        }
        self.cut.run(s, p.num("cut"));
        let clear = p.num("clear");
        self.clear.run(s, clear * 0.6, clear, clear * 0.7);
        self.soft.soften(s, p.num("softs"), -36.0, 5500.0);
        let goal =
            Goal { level: p.num("level"), strength: p.num("even"), most: 24.0, speed: 1.0, voice: p.maybe("voice") };
        self.ride.run(s, &goal);
        self.limiter.limit(s, 0.0, -1.0, 120.0);
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.hum);
        k.one(&mut self.cleaner);
        k.one(&mut self.wait);
        k.one(&mut self.cut);
        k.one(&mut self.clear);
        k.one(&mut self.soft);
        k.one(&mut self.ride);
        k.one(&mut self.limiter);
    }
}

// ---------- Voice Polish ----------

/// Makes a clean voice sound produced: warm, clear and close.
#[derive(Default)]
pub struct Polish {
    low: [Filter; 2],
    clear: ClearVoice,
    leveler: Leveler,
    soft: SoftS,
    limiter: Limiter,
}

impl Effect for Polish {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let [cut, warm] = &mut self.low;
        cut.run(s, &shape(Kind::HighPass, 60.0, 0.7, 0.0));
        warm.run(s, &shape(Kind::LowShelf, 180.0, 0.7, p.num("warm") * 0.07));
        self.clear.run(s, p.num("mud"), p.num("clear"), p.num("air"));
        let x = p.num("punch") / 100.0;
        let press =
            Leveling { threshold: -20.0 - 14.0 * x, ratio: 1.0 + 4.0 * x, attack: 6.0, release: 130.0, gain: 9.0 * x };
        self.leveler.level(s, &press);
        self.soft.soften(s, p.num("softs"), -32.0, 5500.0);
        self.limiter.limit(s, p.num("level"), -1.0, 100.0);
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.low);
        k.one(&mut self.clear);
        self.leveler.keep(k);
        k.one(&mut self.soft);
        k.one(&mut self.limiter);
    }
}

// ---------- Even Loudness ----------

/// Rides the volume: brings up quiet talkers and holds back loud ones.
#[derive(Default)]
pub struct Even {
    ride: Ride,
    limiter: Limiter,
}

impl Effect for Even {
    fn run(&mut self, s: &mut [f32], p: &Params, _: &At) {
        let [level, strength, most, speed] = ["level", "strength", "most", "speed"].map(|name| p.num(name));
        self.ride.run(s, &Goal { level, strength, most, speed, voice: p.maybe("voice") });
        self.limiter.limit(s, 0.0, -1.0, 120.0);
    }

    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.ride);
        k.one(&mut self.limiter);
    }
}

// ---------- Steps ----------

/// Less mud, more of what makes words clear, and more air: each 0 to 100.
#[derive(Default)]
struct ClearVoice([Filter; 3]);

impl ClearVoice {
    fn run(&mut self, s: &mut [f32], mud: f64, clear: f64, air: f64) {
        let shapes = [
            shape(Kind::Peak, 300.0, 0.9, -mud * 0.07),
            shape(Kind::Peak, 3200.0, 0.7, clear * 0.07),
            shape(Kind::HighShelf, 9000.0, 0.7, air * 0.07),
        ];
        self.0.iter_mut().zip(&shapes).for_each(|(filter, f)| filter.run(s, f));
    }
}

impl Kept for ClearVoice {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.0);
    }
}

/// Where `Ride` is going: `level` in dB, at most `most` dB away from how it was.
struct Goal {
    level: f64,
    strength: f64,
    most: f64,
    speed: f64,
    /// How loud the voice is on the whole, if known, so it starts out right.
    voice: Option<f64>,
}

const LOOK: usize = 64; // samples between two looks at the loudness

/// Follows how loud the voice is, leaving pauses out, and moves it towards the goal.
#[derive(Default)]
struct Ride {
    going: bool,
    n: usize,
    sum: f64,
    near: f64,
    usual: Option<f64>,
    g: f64,
    to: f64,
}

impl Ride {
    fn run(&mut self, s: &mut [f32], goal: &Goal) {
        if !self.going {
            self.going = true;
            self.usual = goal.voice;
            self.g = self.wanted(goal);
            self.to = self.g;
        }
        let glide = glide_over(60.0);
        for q in frames_mut(s) {
            let [l, r] = [q[0] as f64, q[1] as f64];
            self.sum += (l * l + r * r) / 2.0;
            self.n += 1;
            if self.n == LOOK {
                self.follow(goal.speed);
                self.to = self.wanted(goal);
            }
            self.g += (self.to - self.g) * glide;
            q[0] = (l * self.g) as f32;
            q[1] = (r * self.g) as f32;
        }
    }

    fn wanted(&self, goal: &Goal) -> f64 {
        let Some(usual) = self.usual else { return 1.0 };
        db_gain(((goal.level - usual) * goal.strength / 100.0).min(goal.most).max(-goal.most))
    }

    fn follow(&mut self, speed: f64) {
        let step = LOOK as f64 / RATE;
        self.near += (self.sum / LOOK as f64 - self.near) * (step / 0.12);
        self.sum = 0.0;
        self.n = 0;
        let now = 10.0 * (self.near + 1e-12).log10();
        if now < -70.0 {
            return;
        }
        let usual = self.usual.get_or_insert(now);
        // Far below the voice is a pause, not a quiet voice; it only counts a little, so a
        // much quieter speaker is still found after a while.
        let over = now - *usual;
        let share = match over {
            _ if over > 0.0 => 1.6,
            _ if over > -12.0 => 1.0,
            _ => 0.08,
        };
        *usual += over * ((step * speed * share) / 1.2).min(1.0);
    }
}

impl Kept for Ride {
    fn keep(&mut self, k: &mut Keep) {
        k.one(&mut self.going);
        k.one(&mut self.n);
        k.one(&mut self.sum);
        k.one(&mut self.near);
        k.one(&mut self.usual);
        k.one(&mut self.g);
        k.one(&mut self.to);
    }
}
