//! The values of an effect's controls. A control with keyframes has one for every block of a
//! piece of sound, so they come as one long list of numbers.

#[derive(Default)]
pub struct Values {
    pub names: Vec<String>,
    /// For each block in turn, a number for each name.
    pub numbers: Vec<f64>,
    pub word_names: Vec<String>,
    /// The same for controls that hold a word: which of several choices.
    pub words: Vec<String>,
    /// Controls that hold a list of numbers, the same for all blocks.
    pub lists: Vec<(String, Vec<f64>)>,
}

impl Values {
    /// The values for one block.
    pub fn at(&self, block: usize) -> Params<'_> {
        Params { values: self, block }
    }
}

pub struct Params<'a> {
    values: &'a Values,
    block: usize,
}

impl<'a> Params<'a> {
    /// A control's number, or None if it isn't set.
    pub fn maybe(&self, name: &str) -> Option<f64> {
        let v = self.values;
        let i = v.names.iter().position(|n| n == name)?;
        v.numbers.get(self.block * v.names.len() + i).copied().filter(|x| x.is_finite())
    }

    /// A control's number. The app sets all of them; one that is missing is 0.
    pub fn num(&self, name: &str) -> f64 {
        self.maybe(name).unwrap_or(0.0)
    }

    /// A control that goes to 100, as a share: 0 to 1.
    pub fn share(&self, name: &str) -> f64 {
        self.num(name) / 100.0
    }

    /// Which choice was made, as the app names it, or nothing.
    pub fn word(&self, name: &str) -> &'a str {
        let v = self.values;
        let Some(i) = v.word_names.iter().position(|n| n == name) else { return "" };
        v.words.get(self.block * v.word_names.len() + i).map_or("", |w| w)
    }

    pub fn list(&self, name: &str) -> Option<&'a [f64]> {
        self.values.lists.iter().find(|(n, _)| n == name).map(|(_, list)| &list[..])
    }
}
