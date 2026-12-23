use serde::{Deserialize, Serialize};
use serde_bytes::ByteBuf;
use std::collections::BTreeMap;
#[cfg(feature = "bindgen")]
use tsify::Tsify;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Directory,
    File,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
pub struct FileInfo {
    #[serde(rename = "type")]
    pub kind: Kind,
    pub size: usize,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
pub struct DirectoryEntry {
    pub name: String,
    #[serde(rename = "type")]
    pub kind: Kind,
    pub size: usize,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "lowercase")]
pub enum Backend {
    #[default]
    Memory,
    Http,
    Opfs,
    Indexeddb,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct FsStatus {
    pub backend: Backend,
    pub revision: u32,
    pub read_only: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "bindgen", tsify(optional))]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "bindgen", tsify(optional))]
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "bindgen", tsify(optional))]
    pub free_bytes: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "bindgen", tsify(optional))]
    pub label: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
#[cfg_attr(feature = "bindgen", tsify(hashmap_as_object))]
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
        #[cfg_attr(feature = "bindgen", tsify(type = "Uint8Array"))]
        bytes: ByteBuf,
    },
    Workspace,
    Clock,
    Spawn {
        path: String,
        args: Vec<String>,
        cwd: String,
        env: BTreeMap<String, String>,
    },
    Wait {
        pid: u32,
    },
    Kill {
        pid: u32,
    },
    Chdir {
        path: String,
    },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub enum Reply {
    Status(FsStatus),
    Info(Option<FileInfo>),
    Bytes(#[cfg_attr(feature = "bindgen", tsify(type = "Uint8Array"))] ByteBuf),
    Entries(Vec<DirectoryEntry>),
    Revision(u32),
    Workspace(Workspace),
    Clock { now: f64, time: String },
    Spawned { pid: u32 },
    Exited { code: i32 },
    Cwd(String),
    Done,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub base_release: String,
    pub changes: u32,
    pub backend: Backend,
}

pub fn is_kernel_path(path: &str) -> bool {
    ["/proc/", "/sys/", "/dev/"]
        .iter()
        .any(|root| path.starts_with(root))
}
