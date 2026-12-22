use crate::host_policy::{HostKind, HostPolicy};
use crate::model::{Details, Executable, Exit, Process, Start};
use crate::process::Processes;
use crate::services::{InterfaceState, Provider, Services};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use topsi_core::system::DirectoryEntry;
use tsify::Tsify;

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub home: String,
    pub version: String,
    pub now: f64,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct MachineState {
    pub processes: Processes,
    pub home: String,
    pub mounts: Vec<String>,
    pub services: Services,
    #[serde(default)]
    pub sequence: u32,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "lowercase")]
pub enum EventKind {
    Starting,
    Running,
    Stopping,
    Exited,
    Caps,
    Cwd,
    Mounts,
    Interfaces,
    Log,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct SystemEvent {
    pub sequence: u32,
    pub pid: u32,
    pub kind: EventKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub result: Option<Exit>,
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
        outcome: Exit,
    },
    Wait {
        caller: u32,
        pid: u32,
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
    Chdir {
        pid: u32,
        path: String,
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
    Interfaces,
    ChildMounts {
        path: String,
        entries: Vec<DirectoryEntry>,
        mounts: Vec<String>,
    },
    VirtualFiles {
        logs: Vec<String>,
        boot: Vec<String>,
    },
    MountList {
        home: String,
        #[serde(rename = "rootBackend")]
        root_backend: String,
        #[serde(rename = "rootReadOnly")]
        root_read_only: bool,
        custom: Vec<CustomMount>,
        generated: Vec<String>,
    },
    ResolveEdits {
        pid: u32,
        paths: Vec<String>,
    },
}

#[derive(Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Available,
    Spawned {
        details: Details,
    },
    Processes {
        items: Vec<Process>,
    },
    Ready {
        changed: bool,
    },
    TimedOut {
        #[serde(rename = "timedOut")]
        timed_out: bool,
    },
    HostPolicy {
        policy: HostPolicy,
    },
    Event {
        event: SystemEvent,
    },
    Sequence {
        value: u32,
    },
    Killed,
    Stopped {
        children: Option<Vec<u32>>,
    },
    Waited {
        outcome: Option<Exit>,
    },
    Completed {
        retain: bool,
    },
    Forgotten,
    Timers,
    Window,
    Measured,
    Cwd {
        path: String,
    },
    ChangedDirectory,
    Generated {
        paths: Vec<String>,
    },
    Mounted,
    Visible {
        visible: bool,
    },
    Resolved {
        prefix: String,
    },
    Provided,
    Revoked {
        names: Vec<String>,
        handles: Vec<u32>,
    },
    Reserved {
        id: u32,
        reason: String,
    },
    Denied,
    Confirmed,
    Activated,
    Valid {
        valid: bool,
    },
    Closed,
    Interfaces {
        records: Vec<InterfaceState>,
    },
    ChildMounts {
        entries: Vec<DirectoryEntry>,
    },
    VirtualFiles {
        files: Vec<VirtualFile>,
        directories: Vec<String>,
    },
    MountList {
        mounts: Vec<MountRecord>,
    },
    ResolvedEdits {
        prefix: String,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[tsify(hashmap_as_object)]
pub struct VirtualFile {
    pub path: String,
    pub bytes: Vec<u8>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct CustomMount {
    pub path: String,
    pub backend: String,
    pub read_only: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct MountRecord {
    pub path: String,
    pub source: String,
    pub writable: bool,
    pub exportable: bool,
}

pub(crate) fn restored_mounts(mounts: Vec<String>) -> BTreeSet<String> {
    mounts.into_iter().collect()
}

pub(crate) fn save_mounts(mounts: &BTreeSet<String>) -> Vec<String> {
    mounts.iter().cloned().collect()
}
