use serde::{Deserialize, Serialize};
use tsify::Tsify;

pub use topsi_core::edit::{Change, Edit, Operation};
pub use topsi_core::system::{DirectoryEntry, FileInfo, Kind};

#[derive(Tsify, Serialize, Deserialize, Clone)]
pub struct IndexedFile {
    pub path: String,
    pub size: usize,
}

pub struct Copy {
    pub path: String,
    pub source: String,
}
