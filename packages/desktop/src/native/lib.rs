mod desktop;
mod settings;
mod walk;

use serde::{Deserialize, Serialize};
use topsi_core::system::{Call, Reply};
use tsify::Tsify;

pub use desktop::Desktop;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub enum Modifier {
    Alt,
    Control,
    Meta,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub struct Keys {
    pub modifier: Modifier,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub struct WmSettings {
    pub gap: u32,
    pub min_width: u32,
    pub keys: Keys,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "lowercase")]
pub enum Position {
    Top,
    Centre,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "lowercase")]
pub enum SourceKind {
    Apps,
    Commands,
    Files,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Tsify)]
pub struct PickerSettings {
    pub position: Position,
    pub lines: u32,
    pub sources: Vec<SourceKind>,
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct Config {
    pub home: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct SearchSource {
    pub name: String,
    pub description: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct SearchEntry {
    pub value: String,
    pub label: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub description: Option<String>,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct State {
    pub home: String,
    pub wm: WmSettings,
    pub picker: PickerSettings,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Load,
    Walk {
        id: u32,
        roots: Vec<String>,
    },
    Shortcut {
        key: String,
        modified: bool,
        repeat: bool,
        focused: Option<u32>,
    },
    Storage {
        backend: String,
        #[serde(rename = "readOnly")]
        read_only: bool,
    },
    SearchEntries {
        apps: Vec<SearchSource>,
        commands: Vec<SearchSource>,
        files: Vec<String>,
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
    Call {
        request: u32,
        call: Call,
    },
    Settings {
        wm: WmSettings,
        picker: PickerSettings,
        problems: Vec<String>,
    },
    Found {
        id: u32,
        paths: Vec<String>,
    },
    Shortcut {
        actions: Vec<Shortcut>,
    },
    StorageText {
        text: String,
    },
    SearchEntries {
        entries: Vec<SearchEntry>,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Shortcut {
    OpenTerminal,
    Search,
    FocusPage,
    FocusWindow,
    Close { id: u32 },
    FocusToward { direction: Direction },
    SwitchWorkspace { workspace: u32 },
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Direction {
    Left,
    Right,
    Up,
    Down,
}

topsi_core::export!(Desktop);

#[cfg(test)]
mod tests;
