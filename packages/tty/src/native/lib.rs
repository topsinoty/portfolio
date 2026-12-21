mod screen;
mod terminal;
mod transcript;

use serde::{Deserialize, Serialize};
use topsi_core::Package;
use tsify::Tsify;

pub use screen::Grid;
use terminal::Screen;
use transcript::Transcript;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub struct Cell {
    pub char: String,
    pub style: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub struct Run {
    pub text: String,
    pub style: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct Line {
    pub index: usize,
    pub before: Vec<Run>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub cursor: Option<String>,
    pub after: Vec<Run>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct Frame {
    pub dropped: usize,
    pub total: usize,
    pub lines: Vec<Line>,
}

#[derive(Clone, Copy, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum TtyMode {
    Terminal,
    Transcript,
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct Config {
    pub kind: TtyMode,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub columns: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub rows: Option<usize>,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct TerminalState {
    pub grid: Grid,
    pub drawn: usize,
    pub cursor_row: Option<usize>,
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct State {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub terminal: Option<TerminalState>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub transcript: Option<TranscriptState>,
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct TranscriptState {
    pub entries: Vec<(String, String)>,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Write {
        text: String,
    },
    Resize {
        columns: usize,
        rows: usize,
    },
    Draw,
    Key {
        key: String,
        ctrl: bool,
        alt: bool,
        meta: bool,
        selection: bool,
    },
    Paste {
        text: String,
    },
    Record {
        key: String,
        text: String,
    },
    Replay {
        key: String,
    },
}

#[derive(Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Changed { visible: String },
    Frame(Frame),
    Input { data: String },
    Interrupt,
    Replayed { text: String },
}

enum Runtime {
    Terminal(Screen),
    Transcript(Transcript),
}

pub struct Terminal(Runtime);

impl Package for Terminal {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = State;
    type Error = &'static str;

    fn new(config: Config) -> Result<Self, Self::Error> {
        match config.kind {
            TtyMode::Terminal => Ok(Self(Runtime::Terminal(Screen::new(
                config.columns.ok_or("MISSING_COLUMNS")?,
                config.rows.ok_or("MISSING_ROWS")?,
            )))),
            TtyMode::Transcript => Ok(Self(Runtime::Transcript(Transcript::new()))),
        }
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        match (&mut self.0, message) {
            (Runtime::Terminal(terminal), message) => terminal.step(message),
            (Runtime::Transcript(transcript), Message::Record { key, text }) => {
                transcript.record(key, text);
                Ok(vec![])
            }
            (Runtime::Transcript(transcript), Message::Replay { key }) => {
                Ok(vec![Effect::Replayed {
                    text: transcript.replay(&key),
                }])
            }
            (Runtime::Transcript(_), _) => Err("MESSAGE_MODE"),
        }
    }

    fn save(&self) -> State {
        match &self.0 {
            Runtime::Terminal(terminal) => State {
                terminal: Some(terminal.save()),
                transcript: None,
            },
            Runtime::Transcript(transcript) => State {
                terminal: None,
                transcript: Some(TranscriptState {
                    entries: transcript.save(),
                }),
            },
        }
    }

    fn restore(state: State) -> Result<Self, Self::Error> {
        match (state.terminal, state.transcript) {
            (Some(terminal), None) => Ok(Self(Runtime::Terminal(Screen::restore(terminal)))),
            (None, Some(transcript)) => Ok(Self(Runtime::Transcript(Transcript::restore(
                transcript.entries,
            )))),
            _ => Err("INVALID_STATE"),
        }
    }
}

topsi_core::export!(Terminal);

#[cfg(test)]
mod tests;
