//! Keeps the app open if the engine trips over something, such as a file nobody thought of.

use napi::bindgen_prelude::*;
use std::panic::{catch_unwind, AssertUnwindSafe};

/// Does a task's work. If that panics, the task fails with an error; without this the whole
/// app would close. Functions that aren't tasks have `catch_unwind` for the same.
pub fn careful<T>(work: impl FnOnce() -> Result<T>) -> Result<T> {
    let tripped = |_| Err(Error::from_reason("The engine ran into something it can't handle"));
    catch_unwind(AssertUnwindSafe(work)).unwrap_or_else(tripped)
}
