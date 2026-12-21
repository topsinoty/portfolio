use crate::Machine;
use crate::contract::{self, Config, Effect, MachineState, Message};
use crate::model::Process;
use crate::process::Processes;
use crate::services;
use topsi_core::Package;
use tsify::Tsify;
use wasm_bindgen::prelude::{JsError, JsValue};

fn error_message(error: JsError) -> String {
    let value: JsValue = error.into();
    js_sys::Reflect::get(&value, &JsValue::from_str("message"))
        .ok()
        .and_then(|message| message.as_string())
        .unwrap_or_else(|| "PACKAGE_ERROR".into())
}

impl Package for Machine {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = MachineState;
    type Error = String;

    fn new(config: Config) -> Result<Self, Self::Error> {
        Ok(Self {
            processes: Processes::new(config.version, config.now),
            home: config.home,
            mounts: Default::default(),
            services: services::Services::default(),
        })
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        let effect = match message {
            Message::Available => {
                self.processes.available().map_err(str::to_string)?;
                Effect::Available
            }
            Message::Spawn {
                executable,
                mut start,
                now,
            } => {
                start.started_at = now;
                let pid = self
                    .processes
                    .spawn(executable, start)
                    .map_err(str::to_string)?;
                let info = self
                    .processes
                    .task(pid)
                    .map_err(str::to_string)?
                    .info
                    .clone();
                Effect::Spawned { details: info }
            }
            Message::Ps => {
                let items = self
                    .processes
                    .active
                    .values()
                    .map(|task| {
                        let handles = self
                            .services
                            .leases
                            .values()
                            .filter(|lease| {
                                lease.pid == task.info.pid
                                    && matches!(lease.status, services::Status::Active)
                            })
                            .map(|lease| lease.name.clone())
                            .collect();
                        Process {
                            info: task.info.clone(),
                            handles,
                        }
                    })
                    .collect();
                Effect::Processes { items }
            }
            Message::Ready { pid } => Effect::Ready {
                changed: self.processes.ready(pid),
            },
            Message::Kill { caller, pid } => {
                self.processes
                    .can_kill(caller, pid)
                    .map_err(str::to_string)?;
                Effect::Killed
            }
            Message::Stop { outcome } => Effect::Stopped {
                children: self.processes.stop(outcome).map_err(str::to_string)?,
            },
            Message::Wait { caller, pid } => Effect::Waited {
                outcome: self.processes.wait(caller, pid).map_err(str::to_string)?,
            },
            Message::Complete { pid } => Effect::Completed {
                retain: self.processes.complete(pid).map_err(str::to_string)?.1,
            },
            Message::Forget { pid } => {
                self.processes.forget(pid);
                Effect::Forgotten
            }
            Message::Timers { pid, count } => {
                self.processes
                    .task(pid)
                    .map_err(str::to_string)?
                    .info
                    .timers = count;
                Effect::Timers
            }
            Message::Window { pid, id } => {
                self.processes
                    .task(pid)
                    .map_err(str::to_string)?
                    .info
                    .window = id;
                Effect::Window
            }
            Message::Measure { pid, bytes } => {
                if !(0.0..=9_007_199_254_740_991.0).contains(&bytes) || bytes.fract() != 0.0 {
                    return Err("INVALID_SIZE".into());
                }
                self.processes
                    .task(pid)
                    .map_err(str::to_string)?
                    .info
                    .measured_bytes = Some(bytes);
                Effect::Measured
            }
            Message::Cwd { pid } => Effect::Cwd {
                path: self
                    .processes
                    .live(pid)
                    .map_err(str::to_string)?
                    .info
                    .cwd
                    .clone(),
            },
            Message::Chdir { pid, path } => {
                let task = self.processes.live(pid).map_err(str::to_string)?;
                if !(task.grants.system && task.grants.can_chdir) {
                    return Err(crate::DENIED.into());
                }
                self.processes.task(pid).map_err(str::to_string)?.info.cwd = path;
                Effect::ChangedDirectory
            }
            Message::Generated => Effect::Generated {
                paths: Machine::generated(self),
            },
            Message::Mount { path } => {
                Machine::mount(self, path).map_err(error_message)?;
                Effect::Mounted
            }
            Message::Visible { pid, path } => Effect::Visible {
                visible: Machine::visible(self, pid, &path),
            },
            Message::Resolve { pid, path, write } => Effect::Resolved {
                prefix: Machine::resolve(self, pid, &path, write).map_err(error_message)?,
            },
            Message::Provide { provider, owner } => {
                Machine::provide(
                    self,
                    services::Provider::into_ts(&provider).map_err(|error| error.to_string())?,
                    owner,
                )
                .map_err(error_message)?;
                Effect::Provided
            }
            Message::Withdraw { name } => {
                let revoked = Machine::withdraw(self, name)
                    .map_err(error_message)?
                    .to_rust()
                    .map_err(|error| error.to_string())?;
                Effect::Revoked {
                    names: revoked.names,
                    handles: revoked.handles,
                }
            }
            Message::Release { pid } => {
                let revoked = Machine::release(self, pid)
                    .map_err(error_message)?
                    .to_rust()
                    .map_err(|error| error.to_string())?;
                Effect::Revoked {
                    names: revoked.names,
                    handles: revoked.handles,
                }
            }
            Message::Reserve {
                pid,
                name,
                focused,
                activated,
            } => Effect::Reserved {
                id: Machine::reserve(self, pid, name, focused, activated).map_err(error_message)?,
            },
            Message::Deny { id } => {
                Machine::deny(self, id);
                Effect::Denied
            }
            Message::Confirm {
                id,
                allowed,
                focused,
            } => {
                Machine::confirm(self, id, allowed, focused).map_err(error_message)?;
                Effect::Confirmed
            }
            Message::Activate { id } => {
                Machine::activate(self, id).map_err(error_message)?;
                Effect::Activated
            }
            Message::Valid { id } => Effect::Valid {
                valid: Machine::valid(self, id),
            },
            Message::Close { id } => {
                Machine::close(self, id);
                Effect::Closed
            }
            Message::Interfaces => Effect::Interfaces {
                records: Machine::interfaces(self)
                    .map_err(error_message)?
                    .into_iter()
                    .map(|record| record.to_rust().map_err(|error| error.to_string()))
                    .collect::<std::result::Result<_, _>>()?,
            },
        };
        Ok(vec![effect])
    }

    fn save(&self) -> MachineState {
        MachineState {
            processes: self.processes.clone(),
            home: self.home.clone(),
            mounts: contract::save_mounts(&self.mounts),
            services: self.services.clone(),
        }
    }

    fn restore(state: MachineState) -> Result<Self, Self::Error> {
        Ok(Self {
            processes: state.processes,
            home: state.home,
            mounts: contract::restored_mounts(state.mounts),
            services: state.services,
        })
    }
}

topsi_core::export!(Machine);
