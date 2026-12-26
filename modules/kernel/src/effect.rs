use crate::model::{Details, Exit, Process};
use crate::mount_list::MountRecord;
use crate::paths::Target;
use crate::services::InterfaceState;
use crate::virtual_files::VirtualFile;
use serde::{Deserialize, Serialize};
use topsi_core::WatchPolicy;
use topsi_core::edit::Edit;
use topsi_core::system::{DirectoryEntry, FileInfo};

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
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

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemEvent {
    pub sequence: u32,
    pub pid: u32,
    pub kind: EventKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<Exit>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Available,
    Journaled {
        sequence: u32,
    },
    Layout {
        layout: crate::layout::Layout,
    },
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
    WatchPolicy {
        policy: WatchPolicy,
    },
    Event {
        event: SystemEvent,
    },
    Sequence {
        value: u32,
    },
    Killed,
    Stopped {
        outcome: Exit,
        children: Option<Vec<u32>>,
    },
    Waited {
        outcome: Option<Exit>,
    },
    Piped {
        allowed: bool,
    },
    Completed {
        retain: bool,
    },
    Forgotten,
    Timers,
    Measured,
    Cwd {
        path: String,
    },
    Located {
        path: String,
    },
    ChangedDirectory,
    Registered,
    Unregistered,
    Generated {
        paths: Vec<String>,
    },
    Mounted {
        path: String,
    },
    Visible {
        visible: bool,
    },
    Resolved {
        target: Target,
    },
    Provided,
    Revoked {
        names: Vec<String>,
        handles: Vec<u32>,
    },
    Reserved {
        id: u32,
        reason: String,
        ask: bool,
    },
    Denied,
    Confirmed,
    Activated,
    Valid {
        valid: bool,
    },
    Closed,
    Info {
        info: Option<FileInfo>,
    },
    Entries {
        entries: Vec<DirectoryEntry>,
    },
    VirtualFiles {
        files: Vec<VirtualFile>,
        directories: Vec<String>,
    },
    Snapshot {
        state: SystemState,
    },
    ResolvedEdits {
        prefix: String,
        edits: Vec<Edit>,
    },
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Device {
    pub name: String,
    pub pids: Vec<u32>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SystemState {
    pub sequence: u32,
    pub processes: Vec<Process>,
    pub interfaces: Vec<InterfaceState>,
    pub devices: Vec<Device>,
    pub mounts: Vec<MountRecord>,
}
