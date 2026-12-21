use crate::{Config, Effect, Message, State, Status};
use serde_bytes::ByteBuf;
use std::collections::BTreeMap;
use topsi_core::Package;
use topsi_core::system::{Backend, Call, Kind, Reply, is_kernel_path};

#[derive(Clone)]
struct Target {
    path: String,
    line: u32,
    status: Status,
}

enum Pending {
    Status(Target),
    Stat(Target),
    Read(Target),
    Write,
    Saved,
}

pub struct Editor {
    state: State,
    last: u32,
    pending: BTreeMap<u32, Pending>,
}

impl Editor {
    fn call(&mut self, pending: Pending, call: Call) -> Vec<Effect> {
        self.last = self.last.wrapping_add(1);
        self.pending.insert(self.last, pending);
        vec![Effect::Call {
            request: self.last,
            call,
        }]
    }

    fn render(&self) -> Effect {
        Effect::Render(self.state.clone())
    }

    fn opened(&mut self, target: Target, value: String) -> Vec<Effect> {
        let path = target.path.clone();
        self.state = State {
            path: Some(target.path),
            line: target.line,
            value,
            status: target.status,
            error: None,
            problems: vec![],
        };
        vec![self.render(), Effect::Opened { path }]
    }

    fn saved(&mut self, status: Status, error: Option<String>) -> Vec<Effect> {
        self.state.status = status;
        self.state.error = error;
        vec![self.render(), Effect::Saved { status }]
    }

    fn store(&mut self) -> Vec<Effect> {
        match &self.state.path {
            Some(path) if self.state.status != Status::ReadOnly => {
                let call = Call::Write {
                    path: path.clone(),
                    bytes: ByteBuf::from(self.state.value.as_bytes()),
                };
                self.call(Pending::Write, call)
            }
            _ => vec![Effect::Saved {
                status: Status::Failed,
            }],
        }
    }

    fn reply(&mut self, pending: Pending, reply: Reply) -> Vec<Effect> {
        match (pending, reply) {
            (Pending::Status(mut target), Reply::Status(status)) => {
                target.status = if is_kernel_path(&target.path) || status.read_only {
                    Status::ReadOnly
                } else if status.backend == Backend::Memory {
                    Status::Memory
                } else {
                    Status::Saved
                };
                let path = target.path.clone();
                self.call(Pending::Stat(target), Call::Stat { path })
            }
            (Pending::Stat(target), Reply::Info(None)) => self.opened(target, String::new()),
            (Pending::Stat(target), Reply::Info(Some(info))) if info.kind == Kind::Directory => {
                let error = format!("{} is a folder. Open a file inside it.", target.path);
                vec![Effect::Refused {
                    path: target.path,
                    error,
                }]
            }
            (Pending::Stat(target), Reply::Info(Some(_))) => {
                let path = target.path.clone();
                self.call(Pending::Read(target), Call::Read { path })
            }
            (Pending::Read(target), Reply::Bytes(bytes)) => {
                self.opened(target, String::from_utf8_lossy(&bytes).into_owned())
            }
            (Pending::Write, Reply::Revision(_)) => self.call(Pending::Saved, Call::Status),
            (Pending::Saved, Reply::Status(status)) => {
                let saved = if status.backend == Backend::Memory {
                    Status::Memory
                } else {
                    Status::Saved
                };
                self.saved(saved, None)
            }
            (pending, _) => self.fail(pending, "UNEXPECTED_REPLY".into()),
        }
    }

    fn fail(&mut self, pending: Pending, error: String) -> Vec<Effect> {
        match pending {
            Pending::Status(target) | Pending::Stat(target) | Pending::Read(target) => {
                vec![Effect::Refused {
                    path: target.path,
                    error,
                }]
            }
            Pending::Write | Pending::Saved => self.saved(Status::Failed, Some(error)),
        }
    }
}

impl Package for Editor {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = State;
    type Error = &'static str;

    fn new(_: Config) -> Result<Self, Self::Error> {
        Self::restore(State {
            path: None,
            line: 1,
            value: String::new(),
            status: Status::Empty,
            error: None,
            problems: vec![],
        })
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        Ok(match message {
            Message::Open { path, line } => {
                let target = Target {
                    path,
                    line: line.unwrap_or(1).max(1),
                    status: Status::Empty,
                };
                self.call(Pending::Status(target), Call::Status)
            }
            Message::Edit { value } => {
                if self.state.status == Status::ReadOnly || self.state.path.is_none() {
                    return Err("READ_ONLY");
                }
                self.state.value = value;
                self.state.status = Status::Pending;
                vec![self.render()]
            }
            Message::Save => self.store(),
            Message::Problems { problems } => {
                self.state.problems = problems;
                vec![self.render()]
            }
            Message::Replied { request, reply } => match self.pending.remove(&request) {
                Some(pending) => self.reply(pending, reply),
                None => vec![],
            },
            Message::Failed { request, error } => match self.pending.remove(&request) {
                Some(pending) => self.fail(pending, error),
                None => vec![],
            },
        })
    }

    fn save(&self) -> State {
        self.state.clone()
    }

    fn restore(state: State) -> Result<Self, Self::Error> {
        Ok(Self {
            state,
            last: 0,
            pending: BTreeMap::new(),
        })
    }
}
