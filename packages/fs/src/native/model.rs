use serde::{Deserialize, Serialize};
use tsify::Tsify;

#[derive(Tsify, Deserialize)]
pub struct IndexedFile {
    pub path: String,
    pub size: usize,
}

#[derive(Tsify, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Directory,
    File,
}

#[derive(Tsify, Serialize)]
pub struct FileInfo {
    #[serde(rename = "type")]
    pub kind: Kind,
    pub size: usize,
}

#[derive(Tsify, Serialize)]
#[tsify(hashmap_as_object)]
pub struct DirectoryEntry {
    pub name: String,
    #[serde(flatten)]
    pub info: FileInfo,
}

#[derive(Tsify, Serialize)]
pub struct Copy {
    pub path: String,
    pub source: String,
}

#[derive(Tsify, Serialize, Deserialize, Debug, Eq, PartialEq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Change {
    Write {
        path: String,
        #[serde(with = "serde_bytes")]
        #[tsify(type = "Uint8Array")]
        value: Vec<u8>,
    },
    Mkdir {
        path: String,
    },
    Remove {
        path: String,
    },
}

impl Change {
    pub fn path(&self) -> &str {
        match self {
            Self::Write { path, .. } | Self::Mkdir { path } | Self::Remove { path } => path,
        }
    }
}

#[derive(Tsify, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Operation {
    Rename { path: String, to: String },
    Restore { path: String },
}

#[derive(Tsify, Deserialize)]
#[serde(untagged)]
pub enum Edit {
    Modify(Change),
    Move(Operation),
}
