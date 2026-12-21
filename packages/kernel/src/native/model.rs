use serde::{Deserialize, Serialize};
use tsify::Tsify;

#[derive(Clone, Copy, PartialEq, Deserialize, Tsify)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Command,
    Window,
    Session,
}

#[derive(Clone, Copy, PartialEq, Serialize, Tsify, Debug)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Starting,
    Running,
    Stopping,
}

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize, Tsify, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Reason {
    Exit,
    Killed,
    Crash,
    Timeout,
    Hung,
    Memory,
    Shutdown,
}

#[derive(Clone, Copy, Serialize, Deserialize, Tsify, Debug)]
pub struct Outcome {
    pub pid: u32,
    pub reason: Reason,
    pub code: i32,
}

#[derive(Default, Deserialize, Tsify)]
#[serde(rename_all = "camelCase", default)]
pub struct Grants {
    pub system: bool,
    pub can_spawn: bool,
    pub can_manage: bool,
    pub can_chdir: bool,
    #[tsify(type = "readonly string[]")]
    pub read: Vec<String>,
    #[tsify(type = "readonly string[]")]
    pub write: Vec<String>,
    #[tsify(type = "readonly string[]")]
    pub uses: Option<Vec<String>>,
}

#[derive(Deserialize, Tsify)]
pub struct Executable {
    pub name: String,
    pub package: String,
    pub version: String,
    pub kind: Kind,
    #[serde(default)]
    pub memory: Option<String>,
}

#[derive(Clone, Serialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct Details {
    pub pid: u32,
    pub parent_pid: u32,
    pub name: String,
    pub package: String,
    pub version: String,
    pub state: State,
    pub args: Vec<String>,
    pub started_at: f64,
    pub cwd: String,
    pub timers: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub window: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub declared_memory: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub measured_bytes: Option<f64>,
}

#[derive(Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct Start {
    pub grants: Grants,
    pub caller: u32,
    pub started_at: f64,
    pub cwd: String,
    pub args: Vec<String>,
    #[serde(default)]
    pub window: Option<String>,
}

#[derive(Serialize, Tsify)]
#[tsify(hashmap_as_object)]
pub struct Process {
    #[serde(flatten)]
    pub info: Details,
    pub handles: Vec<String>,
}

pub struct Task {
    pub info: Details,
    pub grants: Grants,
    pub caller: u32,
    pub outcome: Option<Outcome>,
}

impl Task {
    pub fn new(pid: u32, program: Executable, start: Start) -> Self {
        let parent_pid = if pid == 1 || program.kind == Kind::Command {
            start.caller
        } else {
            1
        };
        let info = Details {
            pid,
            parent_pid,
            name: program.name,
            package: program.package,
            version: program.version,
            declared_memory: program.memory,
            state: if pid == 1 {
                State::Running
            } else {
                State::Starting
            },
            args: start.args,
            started_at: start.started_at,
            cwd: start.cwd,
            window: start.window,
            measured_bytes: None,
            timers: 0,
        };
        Self {
            info,
            grants: start.grants,
            caller: start.caller,
            outcome: None,
        }
    }
}
