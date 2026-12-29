//! The mixer's thread. The app orders the pieces of an edit's sound one by one, each with the
//! pages it takes, and picks them up once they are made. It can go back to before one of the
//! last pieces and order from there again, with other settings.

use super::desk::{Desk, Piece};
use super::pages::{BackPage, EndPage, MixPage, StripPage, VoicePage};
use super::source::Studio;
use std::collections::VecDeque;
use std::io;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender, TryRecvError};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::Duration;

/// The stream of the edit itself.
pub const EDIT: u32 = 0;
/// How long to wait before looking again whether a file is decoded further.
const NOT_YET: Duration = Duration::from_millis(2);

pub struct Numbered<T> {
    pub stream: u32,
    pub number: usize,
    pub page: T,
}

/// All pages that the next piece takes and that weren't sent before.
#[derive(Default)]
pub struct Order {
    pub ends: Vec<Numbered<EndPage>>,
    pub mixes: Vec<Numbered<MixPage>>,
    pub strips: Vec<Numbered<StripPage>>,
    pub voices: Vec<Numbered<VoicePage>>,
    pub backs: Vec<Numbered<BackPage>>,
}

enum Ask {
    Piece(Order),
    /// Forget the pieces from this one on. `turn` counts how often that was asked.
    Back {
        number: usize,
        turn: usize,
    },
}

struct Made {
    turn: usize,
    piece: Result<Piece, String>,
}

/// Dropping it ends its thread and lets go of all files.
pub struct Mixer {
    asks: Sender<Ask>,
    made: Receiver<Made>,
    shared: Arc<Shared>,
    turn: usize,
}

#[derive(Default)]
struct Shared {
    hurry: AtomicBool,
    is_over: AtomicBool,
    waiting_for: Mutex<Option<u32>>,
}

impl Drop for Mixer {
    fn drop(&mut self) {
        self.shared.is_over.store(true, Ordering::Relaxed);
    }
}

impl Mixer {
    /// `keep`: how many pieces it can go back.
    pub fn new(ffmpeg: &str, keep: usize) -> io::Result<Mixer> {
        let (asks, asked) = channel();
        let (give, made) = channel();
        let shared = Arc::<Shared>::default();
        let studio = Studio::new(ffmpeg);
        let worker = Worker {
            studio,
            desk: Desk::new(EDIT),
            before: VecDeque::new(),
            keep,
            orders: VecDeque::new(),
            is_started: false,
            turn: 0,
            asked,
            give,
            shared: shared.clone(),
        };
        thread::Builder::new().name("oberon-mixer".into()).spawn(move || worker.run())?;
        Ok(Mixer { asks, made, shared, turn: 0 })
    }

    pub fn order(&self, order: Order) {
        // If the thread is gone, `take` says so.
        let _ = self.asks.send(Ask::Piece(order));
    }

    /// The next piece, if it is made. An error: it can't go on.
    pub fn take(&self) -> Result<Option<Piece>, String> {
        loop {
            match self.made.try_recv() {
                Ok(made) if made.turn == self.turn => return made.piece.map(Some),
                Ok(_) => {}
                Err(TryRecvError::Empty) => return Ok(None),
                Err(TryRecvError::Disconnected) => return Err("The mixer has stopped".into()),
            }
        }
    }

    /// Goes back to before piece `number`, counted from the start.
    pub fn back(&mut self, number: usize) {
        self.turn += 1;
        let _ = self.asks.send(Ask::Back { number, turn: self.turn });
    }

    /// The next piece can't wait any longer: files that aren't decoded in time are silent in it.
    pub fn hurry(&self, on: bool) {
        self.shared.hurry.store(on, Ordering::Relaxed);
    }

    /// The clip whose sound it had to wait for last.
    pub fn waiting_for(&self) -> Option<u32> {
        *self.shared.waiting_for.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

struct Worker {
    studio: Studio,
    desk: Desk,
    /// The desk before each of the last pieces, the last of them being the one made now.
    before: VecDeque<Desk>,
    keep: usize,
    orders: VecDeque<Order>,
    /// Whether the piece that is made now has been begun.
    is_started: bool,
    turn: usize,
    asked: Receiver<Ask>,
    give: Sender<Made>,
    shared: Arc<Shared>,
}

impl Worker {
    fn run(mut self) {
        let mut is_stuck = false;
        while !self.shared.is_over.load(Ordering::Relaxed) {
            let ask = match (self.is_busy(), is_stuck) {
                (false, _) => self.asked.recv().map_err(|_| RecvTimeoutError::Disconnected),
                (true, true) => self.asked.recv_timeout(NOT_YET),
                (true, false) => self.asked.recv_timeout(Duration::ZERO),
            };
            match ask {
                Ok(ask) => self.note(ask),
                Err(RecvTimeoutError::Timeout) => is_stuck = !self.make_piece(),
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
    }

    fn is_busy(&self) -> bool {
        self.is_started || !self.orders.is_empty()
    }

    fn note(&mut self, ask: Ask) {
        match ask {
            Ask::Piece(order) => self.orders.push_back(order),
            Ask::Back { number, turn } => self.go_back(number, turn),
        }
    }

    fn go_back(&mut self, number: usize, turn: usize) {
        self.turn = turn;
        self.orders.clear();
        // The desks in `before` are those of pieces up to `now`, if that is begun.
        let count = self.studio.now + usize::from(self.is_started) - number.min(self.studio.now);
        self.is_started = false;
        if count == 0 {
            return;
        }
        if self.before.len() < count {
            self.studio.trouble = Some("The mixer can't go back that far".into());
            return;
        }
        let mut later = self.before.split_off(self.before.len() - count);
        if let Some(desk) = later.pop_front() {
            self.desk = desk;
        }
        self.studio.back_to(number);
    }

    /// Goes on with the next piece. False if it has to wait for a file.
    fn make_piece(&mut self) -> bool {
        if !self.is_started {
            let Some(order) = self.orders.pop_front() else { return true };
            self.before.push_back(self.desk.clone());
            // The desk before the piece made now is always there, to go back to its start.
            while self.before.len() > self.keep + 1 {
                self.before.pop_front();
            }
            self.studio.unpack(order);
            self.is_started = true;
        }
        let mut hurry = self.shared.hurry.load(Ordering::Relaxed);
        let was_hurry = hurry;
        let piece = self.desk.read(&mut self.studio, &mut hurry);
        if was_hurry && !hurry {
            self.shared.hurry.store(false, Ordering::Relaxed);
        }
        *self.shared.waiting_for.lock().unwrap_or_else(PoisonError::into_inner) = self.studio.waiting_for;
        let made = match (self.studio.trouble.take(), piece) {
            (trouble, Some(piece)) => Ok(Piece { trouble, ..piece }),
            (Some(trouble), None) => Err(trouble),
            (None, None) => return false,
        };
        self.is_started = false;
        self.studio.now += 1;
        self.studio.tidy(self.keep);
        // Nobody may want it any more.
        let _ = self.give.send(Made { turn: self.turn, piece: made });
        true
    }
}
