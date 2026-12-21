use serde::{Deserialize, Serialize};
use serde_bytes::ByteBuf;
use tsify::Tsify;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Directory,
    File,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Tsify)]
pub struct FileInfo {
    #[serde(rename = "type")]
    pub kind: Kind,
    pub size: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct DirectoryEntry {
    pub name: String,
    #[serde(rename = "type")]
    pub kind: Kind,
    pub size: usize,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "lowercase")]
pub enum Backend {
    Memory,
    Http,
    Node,
    Opfs,
    Indexeddb,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct FsStatus {
    pub backend: Backend,
    pub revision: u32,
    pub read_only: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub free_bytes: Option<f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Call {
    Status,
    Stat {
        path: String,
    },
    Read {
        path: String,
    },
    List {
        path: String,
    },
    Write {
        path: String,
        #[tsify(type = "Uint8Array")]
        bytes: ByteBuf,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Reply {
    Status(FsStatus),
    Info(Option<FileInfo>),
    Bytes(#[tsify(type = "Uint8Array")] ByteBuf),
    Entries(Vec<DirectoryEntry>),
    Revision(u32),
}

pub fn is_kernel_path(path: &str) -> bool {
    ["/proc/", "/sys/", "/dev/"]
        .iter()
        .any(|root| path.starts_with(root))
}
