use crate::paths::normalize;
use serde::{Deserialize, Serialize};
#[cfg(feature = "bindgen")]
use tsify::Tsify;

type Result<T> = std::result::Result<T, &'static str>;

#[derive(Clone, Serialize, Deserialize, Debug, Eq, PartialEq)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Change {
    Write {
        path: String,
        #[serde(with = "serde_bytes")]
        #[cfg_attr(feature = "bindgen", tsify(type = "Uint8Array"))]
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

#[derive(Clone, Serialize, Deserialize, Debug)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Operation {
    Rename { path: String, to: String },
    Restore { path: String },
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(untagged)]
pub enum Edit {
    Modify(Change),
    Move(Operation),
}

impl Edit {
    pub fn paths(&self) -> Vec<&str> {
        match self {
            Self::Modify(change) => vec![change.path()],
            Self::Move(Operation::Rename { path, to }) => vec![path, to],
            Self::Move(Operation::Restore { path }) => vec![path],
        }
    }

    pub fn map(self, convert: impl Fn(&str) -> Result<String>) -> Result<Self> {
        Ok(match self {
            Self::Modify(Change::Write { path, value }) => Self::Modify(Change::Write {
                path: convert(&path)?,
                value,
            }),
            Self::Modify(Change::Mkdir { path }) => Self::Modify(Change::Mkdir {
                path: convert(&path)?,
            }),
            Self::Modify(Change::Remove { path }) => Self::Modify(Change::Remove {
                path: convert(&path)?,
            }),
            Self::Move(Operation::Rename { path, to }) => Self::Move(Operation::Rename {
                path: convert(&path)?,
                to: convert(&to)?,
            }),
            Self::Move(Operation::Restore { path }) => Self::Move(Operation::Restore {
                path: convert(&path)?,
            }),
        })
    }

    pub fn normalized(self) -> Result<Self> {
        self.map(normalize)
    }
}
