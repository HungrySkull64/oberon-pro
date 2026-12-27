//! Reading numbers out of files that may be damaged.

use std::io::{Error, ErrorKind, Result};

pub fn damaged(why: &str) -> Error {
    Error::new(ErrorKind::InvalidData, why)
}

/// What a file may take, in bytes looked at or wiped. Real ones stay far below it. One that
/// points to the same bytes over and over again could keep the computer busy for days.
pub struct Work(u64);

impl Default for Work {
    fn default() -> Self {
        Work(8 << 30)
    }
}

impl Work {
    pub fn take(&mut self, bytes: usize) -> Result<()> {
        self.0 = self.0.checked_sub(bytes as u64).ok_or_else(|| damaged("this file goes in circles"))?;
        Ok(())
    }
}

/// Four letters, or fewer at the end.
pub fn letters(b: &[u8], at: usize) -> &[u8] {
    b.get(at..).map_or(&[], |rest| &rest[..rest.len().min(4)])
}

/// Whole numbers in one of the two orders that bytes can have.
#[derive(Clone, Copy)]
pub enum Order {
    Big,
    Little,
}

impl Order {
    pub fn two(self, b: &[u8], at: usize) -> Result<usize> {
        let x = array(b, at)?;
        Ok(usize::from(match self {
            Order::Big => u16::from_be_bytes(x),
            Order::Little => u16::from_le_bytes(x),
        }))
    }

    pub fn four(self, b: &[u8], at: usize) -> Result<usize> {
        let x = array(b, at)?;
        Ok(match self {
            Order::Big => u32::from_be_bytes(x),
            Order::Little => u32::from_le_bytes(x),
        } as usize)
    }
}

pub fn eight(b: &[u8], at: usize) -> Result<u64> {
    Ok(u64::from_be_bytes(array(b, at)?))
}

fn array<const N: usize>(b: &[u8], at: usize) -> Result<[u8; N]> {
    b.get(at..).and_then(|rest| rest.first_chunk()).copied().ok_or_else(|| damaged("a number is cut off"))
}
