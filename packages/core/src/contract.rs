use crate::watch::{WatchCommand, WatchEffect, WatchState};
use serde::{Deserialize, Serialize};
#[cfg(feature = "bindgen")]
use tsify::Tsify;

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct CoreConfig {
    #[serde(default)]
    #[cfg_attr(feature = "bindgen", tsify(optional))]
    pub capacity: Option<usize>,
}

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub enum CoreMessage {
    Normalize {
        input: String,
        #[serde(default)]
        #[cfg_attr(feature = "bindgen", tsify(optional))]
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
    FormatLog {
        level: String,
        fields: Vec<String>,
    },
    BufferWrite {
        level: String,
        message: String,
    },
    BufferLines,
    CheckFingerprint {
        #[serde(rename = "actualHash")]
        actual_hash: String,
        #[serde(rename = "expectedHash")]
        expected_hash: String,
        #[serde(rename = "actualSize")]
        actual_size: f64,
        #[serde(rename = "expectedSize")]
        expected_size: f64,
    },
    CheckLimit {
        current: f64,
        chunk: f64,
        maximum: f64,
    },
    Watch {
        command: WatchCommand,
    },
}

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub enum CoreEffect {
    Path { value: String },
    Flag { value: bool },
    Compared { value: i32 },
    Canonicalized { value: String },
    TerminalConstants { value: Box<TerminalConstants> },
    LogRecord { level: String, message: String },
    Lines { value: Vec<String> },
    Size { value: f64 },
    Failed { error: String },
    Watch { effect: WatchEffect },
}

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct TerminalConstants {
    pub escape_code: String,
    pub csi: String,
    pub rubout: String,
    pub backspace_key: String,
    pub cursor_keys: CursorKeys,
}

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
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
#[cfg_attr(feature = "bindgen", derive(Tsify))]
pub struct CoreState {
    pub capacity: usize,
    pub lines: Vec<String>,
    pub watchers: Vec<WatchState>,
}
