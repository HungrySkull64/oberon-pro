//! Lets a loop use the wider instructions of today's processors where there are any. The app
//! also has to run without them. What comes out is the same either way.

/// Makes two of a function: one for any processor, and one for those with AVX2, which is
/// taken where it can be. Small functions it calls in a loop must be `#[inline(always)]`, or
/// they stay as they are for any processor.
macro_rules! quick {
    ($(#[$note:meta])* $vis:vis fn $name:ident($($arg:ident: $of:ty),* $(,)?) $(-> $out:ty)? $body:block) => {
        $(#[$note])*
        $vis fn $name($($arg: $of),*) $(-> $out)? {
            #[inline(always)]
            fn work($($arg: $of),*) $(-> $out)? $body
            #[cfg(target_arch = "x86_64")]
            #[target_feature(enable = "avx2")]
            fn wide($($arg: $of),*) $(-> $out)? {
                work($($arg),*)
            }
            #[cfg(target_arch = "x86_64")]
            if std::arch::is_x86_feature_detected!("avx2") {
                // SAFETY: the processor was just asked whether it has them.
                return unsafe { wide($($arg),*) };
            }
            work($($arg),*)
        }
    };
}
pub(super) use quick;
