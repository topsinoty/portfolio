mod model;
mod query;
mod store;
mod transaction;
mod tree;
mod volume;

use serde::{Deserialize, Serialize};
use serde_bytes::ByteBuf;
use topsi_core::system::{Backend, FsStatus};
use tsify::Tsify;

pub use model::{Change, DirectoryEntry, Edit, FileInfo, IndexedFile, Kind, Operation};
pub use store::Files;

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub index: Vec<IndexedFile>,
    #[serde(default)]
    #[tsify(optional)]
    pub directories: Vec<String>,
    #[serde(default)]
    #[tsify(optional)]
    pub changes: Vec<Change>,
    #[serde(default)]
    #[tsify(optional)]
    pub revision: u32,
    #[serde(default)]
    #[tsify(optional)]
    pub read_only: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub error: Option<String>,
    #[serde(default)]
    #[tsify(optional)]
    pub backend: Backend,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub reason: Option<String>,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum FilesMessage {
    Read {
        request: u32,
        path: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[tsify(optional)]
        revision: Option<u32>,
    },
    Stat {
        request: u32,
        path: String,
    },
    List {
        request: u32,
        path: String,
    },
    Paths {
        request: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[tsify(optional)]
        revision: Option<u32>,
    },
    Status {
        request: u32,
    },
    Changes {
        request: u32,
    },
    Indexed {
        request: u32,
        path: String,
    },
    Reset {
        request: u32,
        expected: Vec<Change>,
        ignored: String,
    },
    Commit {
        request: u32,
        expected: u32,
        edits: Vec<Edit>,
    },
    Filled {
        path: String,
        #[tsify(type = "Uint8Array")]
        bytes: ByteBuf,
    },
    Unavailable {
        path: String,
        error: String,
    },
    Persisted {
        request: u32,
    },
    Unsaved {
        request: u32,
        error: String,
    },
    BeginTransaction {
        id: u32,
        revision: u32,
        entries: Vec<(String, ByteBuf)>,
    },
    ReadTransaction {
        id: u32,
        path: String,
    },
    WriteTransaction {
        id: u32,
        path: String,
        value: ByteBuf,
    },
    RemoveTransaction {
        id: u32,
        path: String,
    },
    TakeTransaction {
        id: u32,
    },
    DropTransaction {
        id: u32,
    },
}

#[derive(Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Answer {
    Bytes(#[tsify(type = "Uint8Array")] ByteBuf),
    Info(Option<FileInfo>),
    Entries(Vec<DirectoryEntry>),
    Paths(Vec<String>),
    Revision(u32),
    Status(FsStatus),
    Indexed(bool),
    Changes(Vec<Change>),
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum FilesEffect {
    Reply {
        request: u32,
        answer: Answer,
    },
    Rejected {
        request: u32,
        error: String,
    },
    Fetch {
        path: String,
    },
    Persist {
        request: u32,
        expected: u32,
        revision: u32,
        changes: Vec<Change>,
    },
    TransactionBegun {
        id: u32,
    },
    TransactionValue {
        id: u32,
        value: Option<ByteBuf>,
    },
    TransactionChanged {
        id: u32,
    },
    TransactionEdits {
        id: u32,
        revision: u32,
        edits: Vec<Edit>,
    },
    TransactionDropped {
        id: u32,
    },
}

topsi_core::export_as!(Files, FilesInstance);
