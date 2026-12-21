mod matching;
mod recent;

use serde::{Deserialize, Serialize};
use topsi_core::Package;
use tsify::Tsify;

pub use matching::{filter, match_positions};
pub use recent::{format_recent, parse_recent};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub struct Entry {
    pub value: String,
    pub label: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub description: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub struct Match {
    pub entry: Entry,
    pub positions: Vec<usize>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub struct Used {
    pub value: String,
    pub at: i64,
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct Config {
    pub entries: Vec<Entry>,
    pub recent: String,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct State {
    pub entries: Vec<Entry>,
    pub recent: Vec<Used>,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Filter { query: String, limit: usize },
    Remember { value: String, at: i64 },
}

#[derive(Debug, PartialEq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Matches { matches: Vec<Match> },
    Recent { text: String },
}

pub const RECENT_LIMIT: usize = 200;

pub struct Picker(State);

impl Package for Picker {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = State;
    type Error = &'static str;

    fn new(config: Config) -> Result<Self, Self::Error> {
        Self::restore(State {
            entries: config.entries,
            recent: parse_recent(&config.recent),
        })
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        let state = &mut self.0;
        Ok(vec![match message {
            Message::Filter { query, limit } => Effect::Matches {
                matches: filter(&state.entries, &state.recent, &query, limit),
            },
            Message::Remember { value, at } => {
                match state.recent.iter_mut().find(|used| used.value == value) {
                    Some(used) => used.at = at,
                    None => state.recent.push(Used { value, at }),
                }
                Effect::Recent {
                    text: format_recent(&state.recent, RECENT_LIMIT),
                }
            }
        }])
    }

    fn save(&self) -> State {
        self.0.clone()
    }

    fn restore(state: State) -> Result<Self, Self::Error> {
        Ok(Self(state))
    }
}

topsi_core::export!(Picker);

#[cfg(test)]
mod tests;
