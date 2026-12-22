use serde::{Deserialize, Serialize};
use tsify::Tsify;

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize, Tsify, Debug)]
#[serde(rename_all = "lowercase")]
pub enum ProgramKind {
    Command,
    Window,
    Session,
}

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize, Tsify, Debug)]
#[serde(rename_all = "lowercase")]
pub enum ProcessState {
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
pub struct Exit {
    pub pid: u32,
    pub reason: Reason,
    pub code: i32,
}

impl Reason {
    pub fn exit(self, pid: u32, code: Option<f64>) -> Exit {
        let range = f64::from(i32::MIN)..=f64::from(i32::MAX);
        let code = match self {
            Self::Exit => code
                .filter(|code| code.fract() == 0.0 && range.contains(code))
                .map_or(1, |code| code as i32),
            Self::Killed => 130,
            Self::Shutdown => 0,
            _ => 1,
        };
        Exit {
            pid,
            reason: self,
            code,
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, Tsify)]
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

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct Executable {
    pub name: String,
    pub package: String,
    pub version: String,
    pub kind: ProgramKind,
    #[serde(default)]
    pub memory: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct Details {
    pub pid: u32,
    pub parent_pid: u32,
    pub name: String,
    pub package: String,
    pub version: String,
    pub state: ProcessState,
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

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct Start {
    pub grants: Grants,
    pub caller: u32,
    pub started_at: f64,
    #[serde(default)]
    #[tsify(optional)]
    pub cwd: Option<String>,
    pub args: Vec<String>,
    #[serde(default)]
    pub window: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[tsify(hashmap_as_object)]
pub struct Process {
    #[serde(flatten)]
    pub info: Details,
    pub handles: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct Task {
    pub info: Details,
    pub grants: Grants,
    pub caller: u32,
    pub outcome: Option<Exit>,
}

impl Task {
    pub fn new(pid: u32, program: Executable, start: Start) -> Self {
        let parent_pid = if pid == 1 || program.kind == ProgramKind::Command {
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
                ProcessState::Running
            } else {
                ProcessState::Starting
            },
            args: start.args,
            started_at: start.started_at,
            cwd: start.cwd.unwrap_or_default(),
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
