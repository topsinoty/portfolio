use crate::host_policy::HostPolicy;
use crate::model::{Details, Exit, Process};
use crate::mount_list::MountRecord;
use crate::services::InterfaceState;
use crate::virtual_files::VirtualFile;
use serde::{Deserialize, Serialize};
use topsi_core::system::DirectoryEntry;
use tsify::Tsify;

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
