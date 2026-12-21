mod editor;

use serde::{Deserialize, Serialize};
use topsi_core::system::{Call, Reply};
use tsify::Tsify;

pub use editor::Editor;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "kebab-case")]
pub enum Status {
    Empty,
    Saved,
    Pending,
    Memory,
    Failed,
    ReadOnly,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub struct Problem {
    pub line: u32,
    pub column: u32,
    pub message: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct State {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub path: Option<String>,
    pub line: u32,
    pub value: String,
    pub status: Status,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub error: Option<String>,
    pub problems: Vec<Problem>,
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct Config {}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Open {
        path: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[tsify(optional)]
        line: Option<u32>,
    },
    Edit {
        value: String,
    },
    Save,
    Problems {
        problems: Vec<Problem>,
    },
    Replied {
        request: u32,
        reply: Reply,
    },
    Failed {
        request: u32,
        error: String,
    },
}

#[derive(Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Call { request: u32, call: Call },
    Render(State),
    Opened { path: String },
    Refused { path: String, error: String },
    Saved { status: Status },
}

topsi_core::export!(Editor);

#[cfg(test)]
mod tests;
