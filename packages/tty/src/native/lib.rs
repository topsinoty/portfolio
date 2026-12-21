mod screen;
mod terminal;

use serde::{Deserialize, Serialize};
use tsify::Tsify;

pub use screen::Grid;
pub use terminal::Terminal;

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

#[derive(Serialize, Deserialize, Tsify)]
pub struct Config {
    pub columns: usize,
    pub rows: usize,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub grid: Grid,
    pub drawn: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub cursor_row: Option<usize>,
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
}

#[derive(Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Changed { visible: String },
    Frame(Frame),
    Input { data: String },
    Interrupt,
}

topsi_core::export!(Terminal);

#[cfg(test)]
mod tests;
