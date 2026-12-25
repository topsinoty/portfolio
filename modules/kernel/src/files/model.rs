use serde::{Deserialize, Serialize};

pub use topsi_core::edit::{Change, Edit, Operation};
pub use topsi_core::system::{DirectoryEntry, FileInfo, Kind};

#[derive(Serialize, Deserialize, Clone)]
pub struct IndexedFile {
    pub path: String,
    pub size: usize,
}

pub struct Copy {
    pub path: String,
    pub source: String,
}
