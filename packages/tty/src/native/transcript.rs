const LIMIT: usize = 200_000;
const TERMINALS: usize = 20;

pub struct Transcript(Vec<(String, String)>);

impl Transcript {
    pub fn new() -> Self {
        Self(Vec::new())
    }

    pub fn record(&mut self, key: String, text: String) {
        let previous = self
            .0
            .iter()
            .position(|(saved, _)| saved == &key)
            .map(|index| self.0.remove(index).1)
            .unwrap_or_default();
        let combined = format!("{previous}{text}");
        let start = combined.chars().count().saturating_sub(LIMIT);
        let boundary = combined
            .char_indices()
            .nth(start)
            .map_or(combined.len(), |(index, _)| index);
        self.0.push((key, combined[boundary..].into()));
        while self.0.len() > TERMINALS {
            self.0.remove(0);
        }
    }

    pub fn replay(&self, key: &str) -> String {
        let text = self
            .0
            .iter()
            .find(|(saved, _)| saved == key)
            .map_or("", |(_, text)| text.as_str());
        let end = text.rfind('\n').map_or(0, |index| index + 1);

        text[..end].into()
    }

    pub fn save(&self) -> Vec<(String, String)> {
        self.0.clone()
    }

    pub fn restore(entries: Vec<(String, String)>) -> Self {
        Self(entries)
    }
}
