use crate::effect::EventKind;
use crate::host_policy::HostKind;
use crate::model::{Executable, Exit, Reason, Start};
use crate::mount_list::CustomMount;
use crate::process::Processes;
use crate::services::{Provider, Services};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeSet;
use topsi_core::edit::Edit;
use topsi_core::system::{DirectoryEntry, FileInfo};
use tsify::Tsify;

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub home: String,
    pub version: String,
    pub now: f64,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[tsify(hashmap_as_object)]
pub struct MachineState {
    pub processes: Processes,
    pub home: String,
    pub mounts: Vec<String>,
    pub services: Services,
    #[serde(default)]
    pub sequence: u32,
    #[serde(default)]
    pub programs: Vec<String>,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Available,
    Spawn {
        executable: Executable,
        start: Start,
        now: f64,
    },
    Ps,
    Ready {
        pid: u32,
    },
    Timeout {
        pid: u32,
    },
    HostPolicy {
        source: String,
        kind: HostKind,
        name: String,
    },
    Event {
        kind: EventKind,
        pid: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[tsify(optional)]
        result: Option<Exit>,
    },
    Sequence,
    Kill {
        caller: u32,
        pid: u32,
    },
    Stop {
        pid: u32,
        reason: Reason,
        #[serde(default, deserialize_with = "number")]
        #[tsify(optional, type = "number")]
        code: Option<f64>,
    },
    Wait {
        caller: u32,
        #[serde(deserialize_with = "number")]
        #[tsify(type = "number")]
        pid: Option<f64>,
    },
    Complete {
        pid: u32,
    },
    Forget {
        pid: u32,
    },
    Timers {
        pid: u32,
        count: u32,
    },
    Window {
        pid: u32,
        id: Option<String>,
    },
    Measure {
        pid: u32,
        bytes: f64,
    },
    Cwd {
        pid: u32,
    },
    Locate {
        pid: u32,
        path: String,
    },
    Chdir {
        pid: u32,
        path: String,
        info: Option<FileInfo>,
    },
    Register {
        name: String,
    },
    Unregister {
        name: String,
    },
    Generated,
    Mount {
        path: String,
    },
    Visible {
        pid: u32,
        path: String,
    },
    Resolve {
        pid: u32,
        path: String,
        write: bool,
    },
    Provide {
        provider: Provider,
        owner: u32,
    },
    Withdraw {
        name: String,
    },
    Release {
        pid: u32,
    },
    Reserve {
        pid: u32,
        name: String,
        reason: String,
        focused: bool,
        activated: bool,
    },
    Deny {
        id: u32,
    },
    Confirm {
        id: u32,
        allowed: bool,
        focused: bool,
    },
    Activate {
        id: u32,
    },
    Valid {
        id: u32,
    },
    Close {
        id: u32,
    },
    Stat {
        path: String,
        info: Option<FileInfo>,
    },
    List {
        path: String,
        entries: Vec<DirectoryEntry>,
    },
    VirtualFiles {
        logs: Vec<String>,
        boot: Vec<String>,
    },
    Snapshot {
        #[serde(rename = "rootBackend")]
        root_backend: String,
        #[serde(rename = "rootReadOnly")]
        root_read_only: bool,
        custom: Vec<CustomMount>,
    },
    ResolveEdits {
        pid: u32,
        edits: Vec<Edit>,
    },
}

pub(crate) fn restored_mounts(mounts: Vec<String>) -> BTreeSet<String> {
    mounts.into_iter().collect()
}

pub(crate) fn save_mounts(mounts: &BTreeSet<String>) -> Vec<String> {
    mounts.iter().cloned().collect()
}

fn number<'de, D: Deserializer<'de>>(input: D) -> Result<Option<f64>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Any {
        Number(f64),
        Other(serde::de::IgnoredAny),
    }
    Ok(match Any::deserialize(input)? {
        Any::Number(value) => Some(value),
        Any::Other(_) => None,
    })
}
