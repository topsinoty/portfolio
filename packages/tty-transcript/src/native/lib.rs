use serde::{Deserialize, Serialize};
use topsi_core::Package;
use tsify::Tsify;

const LIMIT: usize = 200_000;
const TERMINALS: usize = 20;

#[derive(Serialize, Deserialize, Tsify)]
pub struct Config {}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct State {
    entries: Vec<(String, String)>,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Record { key: String, text: String },
    Replay { key: String },
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Replayed { text: String },
}

pub struct Transcript(Vec<(String, String)>);

impl Package for Transcript {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = State;
    type Error = &'static str;

    fn new(_: Config) -> Result<Self, Self::Error> {
        Ok(Self(Vec::new()))
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        match message {
            Message::Record { key, text } => {
                let previous = self
                    .0
                    .iter()
                    .position(|(saved, _)| saved == &key)
                    .map(|index| self.0.remove(index).1)
                    .unwrap_or_default();
                let combined = format!("{previous}{text}");
                let start = combined.len().saturating_sub(LIMIT);
                let boundary = combined
                    .char_indices()
                    .find(|(index, _)| *index >= start)
                    .map_or(combined.len(), |(index, _)| index);
                self.0.push((key, combined[boundary..].into()));
                while self.0.len() > TERMINALS {
                    self.0.remove(0);
                }
                Ok(vec![])
            }
            Message::Replay { key } => {
                let text = self
                    .0
                    .iter()
                    .find(|(saved, _)| saved == &key)
                    .map_or("", |(_, text)| text.as_str());
                let end = text.rfind('\n').map_or(0, |index| index + 1);
                Ok(vec![Effect::Replayed {
                    text: text[..end].into(),
                }])
            }
        }
    }

    fn save(&self) -> State {
        State {
            entries: self.0.clone(),
        }
    }

    fn restore(state: State) -> Result<Self, Self::Error> {
        Ok(Self(state.entries))
    }
}

topsi_core::export!(Transcript);
