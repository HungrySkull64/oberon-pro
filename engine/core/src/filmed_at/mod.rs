//! Takes where it was filmed out of a video or photo, for copies that are given to someone
//! else. Phones and cameras write that in the file. It is wiped in place, so nothing moves
//! in the file: every picture and sound stays exactly as it was. Never use it on someone's
//! own file.
//!
//! The files can be damaged, or made to do harm: every length in them is checked, and
//! `Work` ends what would go on for ever.

mod bytes;
mod movie;
mod picture;
mod text;

use bytes::{damaged, Work};
use std::fs::{File, OpenOptions};
use std::io::{Read, Result, Seek, SeekFrom, Write};
use std::path::Path;

/// Bytes of a photo.
const LARGEST_PHOTO: u64 = 256 << 20;

/// What the wipers read and write: a file, or a part of one.
trait Place {
    fn size(&self) -> u64;
    /// `n` bytes from `at` on; fewer at the end.
    fn read(&mut self, at: u64, n: u64) -> Result<Vec<u8>>;
    fn write(&mut self, at: u64, bytes: &[u8]) -> Result<()>;
}

struct OnDisk {
    file: File,
    size: u64,
}

impl Place for OnDisk {
    fn size(&self) -> u64 {
        self.size
    }

    fn read(&mut self, at: u64, n: u64) -> Result<Vec<u8>> {
        let mut out = vec![0; n.min(self.size.saturating_sub(at)) as usize];
        self.file.seek(SeekFrom::Start(at))?;
        self.file.read_exact(&mut out)?;
        Ok(out)
    }

    fn write(&mut self, at: u64, bytes: &[u8]) -> Result<()> {
        if at.checked_add(bytes.len() as u64).is_none_or(|end| end > self.size) {
            return Err(damaged("this goes on after the end of the file"));
        }
        self.file.seek(SeekFrom::Start(at))?;
        self.file.write_all(bytes)
    }
}

/// Ok(false) if this kind of file may have a place in it that can't be taken out, and an
/// error if this one is damaged.
pub fn wipe_place(path: &Path) -> Result<bool> {
    let file = OpenOptions::new().read(true).write(true).open(path)?;
    let size = file.metadata()?.len();
    let mut on_disk = OnDisk { file, size };
    let mut work = Work::default();
    let head = on_disk.read(0, 16)?;
    if movie::is_movie(&head) {
        movie::wipe_movie(&mut on_disk, &mut work)?;
    } else if picture::is_picture(&head) {
        if size > LARGEST_PHOTO {
            return Ok(false);
        }
        let mut all = on_disk.read(0, size)?;
        if picture::wipe_picture(&mut all, &mut work)? {
            on_disk.write(0, &all)?;
        }
    } else {
        // Camcorders put it between the pictures.
        let ending = path.extension().map(|e| e.to_ascii_lowercase());
        return Ok(!ending.is_some_and(|e| e == "mts" || e == "m2ts"));
    }
    Ok(true)
}

#[cfg(test)]
mod tests;
