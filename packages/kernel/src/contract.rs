use crate::effect::EventKind;
use crate::model::{Executable, Exit, Reason, Start};
use crate::mount_list::CustomMount;
use crate::process::Processes;
use crate::services::{Provider, Services};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeSet;
use topsi_core::edit::Edit;
use topsi_core::paths::{expand_home, normalize};
use topsi_core::system::{DirectoryEntry, FileInfo};

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutConfig {
    pub root: String,
    pub config_dir: String,
    pub state_dir: String,
    pub apps_dir: String,
    pub user: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub root: String,
    pub config_dir: String,
    pub state_dir: String,
    pub apps_dir: String,
    pub user_home: String,
}

impl Layout {
    pub fn place(&self, name: &str) -> Option<&String> {
        match name {
            "ROOT" => Some(&self.root),
            "CONFIG_DIR" => Some(&self.config_dir),
            "STATE_DIR" => Some(&self.state_dir),
            "APPS_DIR" => Some(&self.apps_dir),
            "USER_HOME" => Some(&self.user_home),
            _ => None,
        }
    }

    pub fn scope(&self, grant: &str) -> String {
        let (head, rest) = grant.split_once('/').unwrap_or((grant, ""));
        match self.place(head) {
            Some(place) if rest.is_empty() => place.clone(),
            Some(place) => format!("{place}/{rest}"),
            None if head == "~" => format!("{}{}", self.user_home, grant.trim_start_matches('~')),
            None => grant.into(),
        }
    }
}

impl LayoutConfig {
    pub fn resolve(self) -> Result<Layout, &'static str> {
        if self.user.is_empty() || self.user.contains('/') {
            return Err("INVALID_USER");
        }
        let root = normalize(&self.root)?;
        let user_home = normalize(&format!(
            "{}/home/{}",
            root.trim_end_matches('/'),
            self.user
        ))?;
        let place = |path: &str| normalize(&expand_home(path, &user_home));
        Ok(Layout {
            config_dir: place(&self.config_dir)?,
            state_dir: place(&self.state_dir)?,
            apps_dir: place(&self.apps_dir)?,
            root,
            user_home,
        })
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub layout: LayoutConfig,
    pub version: String,
    pub now: f64,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct MachineState {
    pub processes: Processes,
    pub layout: Layout,
    pub mounts: Vec<String>,
    pub services: Services,
    #[serde(default)]
    pub sequence: u32,
    #[serde(default)]
    pub programs: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Available,
    Layout,
    Journal {
        line: String,
    },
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
    WatchPolicy {
        source: String,
        name: String,
    },
    Event {
        kind: EventKind,
        pid: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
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
        code: Option<f64>,
    },
    Wait {
        caller: u32,
        #[serde(deserialize_with = "number")]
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
    VirtualFiles,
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

#[cfg(test)]
mod tests {
    use super::LayoutConfig;

    fn config(user: &str) -> LayoutConfig {
        LayoutConfig {
            root: "/".into(),
            config_dir: "~/.config".into(),
            state_dir: "~/.local/state".into(),
            apps_dir: "/var/apps".into(),
            user: user.into(),
        }
    }

    #[test]
    fn layout_places_follow_the_user() {
        let layout = config("ada")
            .resolve()
            .unwrap_or_else(|error| panic!("{error}"));
        assert_eq!(layout.user_home, "/home/ada");
        assert_eq!(layout.config_dir, "/home/ada/.config");
        assert_eq!(layout.state_dir, "/home/ada/.local/state");
        assert_eq!(layout.apps_dir, "/var/apps");
        assert_eq!(
            layout.place("APPS_DIR").map(String::as_str),
            Some("/var/apps")
        );
        assert!(layout.place("/var").is_none());
        assert_eq!(layout.scope("STATE_DIR"), "/home/ada/.local/state");
        assert_eq!(
            layout.scope("STATE_DIR/history"),
            "/home/ada/.local/state/history"
        );
        assert_eq!(layout.scope("~"), "/home/ada");
        assert_eq!(layout.scope("~/notes"), "/home/ada/notes");
        assert_eq!(layout.scope("/etc"), "/etc");
        assert_eq!(layout.scope("NOPE/x"), "NOPE/x");
        assert!(config("").resolve().is_err());
        assert!(config("a/b").resolve().is_err());
    }
}
