use crate::watch::{WatchCommand, WatchEffect, WatchState};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CoreMessage {
    Normalize {
        input: String,
        #[serde(default)]
        cwd: Option<String>,
    },
    IsFilePath {
        path: String,
    },
    ExpandHome {
        path: String,
        home: String,
    },
    ParentOf {
        path: String,
    },
    NameOf {
        path: String,
    },
    IsWithin {
        path: String,
        root: String,
    },
    ComparePaths {
        left: String,
        right: String,
    },
    CompareNames {
        left: String,
        right: String,
    },
    Canonicalize {
        value: String,
    },
    Terminal,
    ControlKey {
        letter: String,
    },
    IsDigits {
        value: String,
    },
    ContentType {
        path: String,
    },
    Watch {
        command: WatchCommand,
    },
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CoreEffect {
    Path { value: String },
    Flag { value: bool },
    Compared { value: i32 },
    Canonicalized { value: String },
    TerminalConstants { value: Box<TerminalConstants> },
    Failed { error: String },
    Watch { effect: WatchEffect },
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalConstants {
    pub escape_code: String,
    pub csi: String,
    pub rubout: String,
    pub backspace_key: String,
    pub cursor_keys: CursorKeys,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorKeys {
    pub up: String,
    pub down: String,
    pub right: String,
    pub left: String,
    pub home: String,
    pub end: String,
    pub forward_delete: String,
}

#[derive(Serialize, Deserialize)]
pub struct CoreState {
    pub watchers: Vec<WatchState>,
}
