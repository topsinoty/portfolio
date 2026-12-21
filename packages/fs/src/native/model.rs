use crate::tree::{Result, normalize};
use serde::{Deserialize, Serialize};
use tsify::Tsify;

#[derive(Tsify, Serialize, Deserialize, Clone)]
pub struct IndexedFile {
    pub path: String,
    pub size: usize,
}

#[derive(Debug, Tsify, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Directory,
    File,
}

#[derive(Debug, Tsify, Serialize, Deserialize)]
pub struct FileInfo {
    #[serde(rename = "type")]
    pub kind: Kind,
    pub size: usize,
}

#[derive(Debug, Tsify, Serialize, Deserialize)]
pub struct DirectoryEntry {
    pub name: String,
    #[serde(rename = "type")]
    pub kind: Kind,
    pub size: usize,
}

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

#[derive(Tsify, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Operation {
    Rename { path: String, to: String },
    Restore { path: String },
}

#[derive(Tsify, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Edit {
    Modify(Change),
    Move(Operation),
}

impl Edit {
    pub fn normalized(self) -> Result<Self> {
        Ok(match self {
            Self::Modify(Change::Write { path, value }) => Self::Modify(Change::Write {
                path: normalize(&path)?,
                value,
            }),
            Self::Modify(Change::Mkdir { path }) => Self::Modify(Change::Mkdir {
                path: normalize(&path)?,
            }),
            Self::Modify(Change::Remove { path }) => Self::Modify(Change::Remove {
                path: normalize(&path)?,
            }),
            Self::Move(Operation::Rename { path, to }) => Self::Move(Operation::Rename {
                path: normalize(&path)?,
                to: normalize(&to)?,
            }),
            Self::Move(Operation::Restore { path }) => Self::Move(Operation::Restore {
                path: normalize(&path)?,
            }),
        })
    }
}
