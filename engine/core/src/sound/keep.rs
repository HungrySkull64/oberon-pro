//! What an effect remembers, as bytes and back. An effect lists its fields once, in
//! `Effect::keep`: that saves them, or puts back what was saved.

pub struct Keep<'a> {
    from: Option<&'a [u8]>,
    to: Vec<u8>,
}

impl<'a> Keep<'a> {
    pub fn save() -> Keep<'static> {
        Keep { from: None, to: Vec::new() }
    }

    pub fn load(bytes: &'a [u8]) -> Keep<'a> {
        Keep { from: Some(bytes), to: Vec::new() }
    }

    pub fn bytes(self) -> Vec<u8> {
        self.to
    }

    /// Saves a field, or gets it back.
    pub fn one<T: Kept>(&mut self, field: &mut T) {
        field.keep(self);
    }

    fn take(&mut self, count: usize) -> &'a [u8] {
        let from = self.from.unwrap_or_default();
        let (now, rest) = from.split_at(count.min(from.len()));
        self.from = Some(rest);
        now
    }
}

/// Something that can be remembered.
pub trait Kept {
    fn keep(&mut self, k: &mut Keep);
}

/// A plain number. The bytes only ever go back to where they came from: the same computer.
trait Number: Copy + Default {
    const SIZE: usize = std::mem::size_of::<Self>();
    fn get(from: &[u8]) -> Self;
}

macro_rules! numbers {
    ($($t:ty),*) => {$(
        impl Number for $t {
            fn get(from: &[u8]) -> Self {
                from.try_into().map(<$t>::from_ne_bytes).unwrap_or_default()
            }
        }
        impl Kept for $t {
            fn keep(&mut self, k: &mut Keep) {
                if k.from.is_some() {
                    *self = <$t>::get(k.take(<$t>::SIZE));
                } else {
                    k.to.extend_from_slice(&self.to_ne_bytes());
                }
            }
        }
        impl Kept for Vec<$t> {
            fn keep(&mut self, k: &mut Keep) {
                let mut count = self.len();
                k.one(&mut count);
                if k.from.is_some() {
                    let bytes = k.take(count.saturating_mul(<$t>::SIZE));
                    self.clear();
                    self.extend(bytes.chunks_exact(<$t>::SIZE).map(<$t>::get));
                } else {
                    // All at once: a long echo is millions of numbers.
                    let start = k.to.len();
                    k.to.resize(start + count * <$t>::SIZE, 0);
                    let to = k.to[start..].chunks_exact_mut(<$t>::SIZE);
                    to.zip(self.iter()).for_each(|(to, x)| to.copy_from_slice(&x.to_ne_bytes()));
                }
            }
        }
    )*};
}
numbers!(f32, f64, usize, i64);

impl Kept for bool {
    fn keep(&mut self, k: &mut Keep) {
        let mut n = *self as usize;
        k.one(&mut n);
        *self = n != 0;
    }
}

impl<T: Kept + Default> Kept for Option<T> {
    fn keep(&mut self, k: &mut Keep) {
        let mut there = self.is_some();
        k.one(&mut there);
        if there {
            k.one(self.get_or_insert_with(T::default));
        } else {
            *self = None;
        }
    }
}

impl<T: Kept, const N: usize> Kept for [T; N] {
    fn keep(&mut self, k: &mut Keep) {
        self.iter_mut().for_each(|x| k.one(x));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    type Fields = (f64, usize, bool, Option<f64>, Vec<f32>, [f64; 2]);

    fn keep((a, b, c, d, e, f): &mut Fields, k: &mut Keep) {
        k.one(a);
        k.one(b);
        k.one(c);
        k.one(d);
        k.one(e);
        k.one(f);
    }

    #[test]
    fn what_is_saved_comes_back() {
        let mut was: Fields = (0.1, 7, true, Some(-3.5), vec![1.0, 2.5], [4.0, 5.0]);
        let mut k = Keep::save();
        keep(&mut was, &mut k);
        let bytes = k.bytes();
        let mut now: Fields = (9.0, 9, false, None, vec![9.0; 5], [9.0; 2]);
        keep(&mut now, &mut Keep::load(&bytes));
        assert_eq!(now, was);
    }

    #[test]
    fn bytes_that_stop_early_give_nothing_wild() {
        let mut was: Fields = (0.1, 7, true, None, vec![1.0; 100], [4.0, 5.0]);
        let mut k = Keep::save();
        keep(&mut was, &mut k);
        let bytes = k.bytes();
        let mut now: Fields = Default::default();
        keep(&mut now, &mut Keep::load(&bytes[..60]));
        assert!(now.4.len() < 100 && now.5 == [0.0, 0.0]);
    }
}
