use crate::Machine;
use crate::contract::{self, Config, MachineState, Message};
use crate::effect::{Effect, EventKind as K, SystemEvent};
use crate::model::Exit;
use crate::process::Processes;
use crate::services;
use topsi_core::Package;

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
            sequence: 0,
            programs: Default::default(),
        })
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        let mut notes: Vec<(K, u32, Option<Exit>)> = Vec::new();
        let effect = match message {
            Message::Available => {
                self.available().map_err(str::to_string)?;
                Effect::Available
            }
            Message::Spawn {
                executable,
                mut start,
                now,
            } => {
                start.started_at = now;
                let info = self.spawn(executable, start)?;
                notes.push((K::Starting, info.pid, None));
                Effect::Spawned { details: info }
            }
            Message::Ps => Effect::Processes { items: self.ps() },
            Message::Ready { pid } => {
                let changed = self.ready(pid);
                if changed {
                    notes.push((K::Running, pid, None));
                }
                Effect::Ready { changed }
            }
            Message::Timeout { pid } => Effect::TimedOut {
                timed_out: self.processes.timed_out(pid),
            },
            Message::HostPolicy { source, kind, name } => Effect::HostPolicy {
                policy: crate::host_policy::resolve(&source, kind, &name)?,
            },
            Message::Event { kind, pid, result } => self.event(kind, pid, result),
            Message::Sequence => Effect::Sequence {
                value: self.sequence,
            },
            Message::Kill { caller, pid } => {
                self.kill(caller, pid).map_err(str::to_string)?;
                Effect::Killed
            }
            Message::Stop { pid, reason, code } => {
                let (outcome, children) = self.stop(pid, reason, code)?;
                if children.is_some() {
                    notes.push((K::Stopping, pid, None));
                }
                Effect::Stopped { outcome, children }
            }
            Message::Wait { caller, pid } => Effect::Waited {
                outcome: self.wait(caller, pid).map_err(str::to_string)?,
            },
            Message::Complete { pid } => {
                let (outcome, retain) = self.complete(pid)?;
                notes.push((K::Exited, pid, Some(outcome)));
                Effect::Completed { retain }
            }
            Message::Forget { pid } => {
                self.forget(pid);
                Effect::Forgotten
            }
            Message::Timers { pid, count } => {
                self.timers(pid, count)?;
                notes.push((K::Caps, pid, None));
                Effect::Timers
            }
            Message::Window { pid, id } => {
                self.window(pid, id)?;
                notes.push((K::Caps, pid, None));
                Effect::Window
            }
            Message::Measure { pid, bytes } => {
                self.measure(pid, bytes)?;
                notes.push((K::Caps, pid, None));
                Effect::Measured
            }
            Message::Cwd { pid } => Effect::Cwd {
                path: self.cwd(pid).map_err(str::to_string)?,
            },
            Message::Locate { pid, path } => Effect::Located {
                path: self.locate(pid, &path)?,
            },
            Message::Chdir { pid, path, info } => {
                self.chdir(pid, &path, info)?;
                notes.push((K::Cwd, pid, None));
                Effect::ChangedDirectory
            }
            Message::Register { name } => {
                self.register(name)?;
                Effect::Registered
            }
            Message::Unregister { name } => {
                self.unregister(&name);
                Effect::Unregistered
            }
            Message::Generated => Effect::Generated {
                paths: self.generated(),
            },
            Message::Mount { path } => {
                notes.push((K::Mounts, 1, None));
                Effect::Mounted {
                    path: self.mount(&path)?,
                }
            }
            Message::Visible { pid, path } => Effect::Visible {
                visible: self.visible(pid, &path),
            },
            Message::Resolve { pid, path, write } => Effect::Resolved {
                target: self.resolve(pid, &path, write)?,
            },
            Message::Provide { provider, owner } => {
                self.provide(provider, owner)?;
                notes.push((K::Interfaces, owner, None));
                Effect::Provided
            }
            Message::Withdraw { name } => {
                if let Some(owner) = self.owner(&name) {
                    notes.push((K::Interfaces, owner, None));
                }
                let revoked = self.withdraw(name);
                notes.extend(revoked.active.iter().map(|pid| (K::Caps, *pid, None)));
                Effect::Revoked {
                    names: revoked.names,
                    handles: revoked.handles,
                }
            }
            Message::Release { pid } => {
                let revoked = self.release(pid);
                notes.extend(revoked.active.iter().map(|pid| (K::Caps, *pid, None)));
                Effect::Revoked {
                    names: revoked.names,
                    handles: revoked.handles,
                }
            }
            Message::Reserve {
                pid,
                name,
                reason,
                focused,
                activated,
            } => {
                let (id, ask) = self.reserve(pid, name, focused, activated)?;
                Effect::Reserved {
                    id,
                    ask,
                    reason: reason.chars().take(240).collect(),
                }
            }
            Message::Deny { id } => {
                self.deny(id);
                Effect::Denied
            }
            Message::Confirm {
                id,
                allowed,
                focused,
            } => {
                self.confirm(id, allowed, focused).map_err(str::to_string)?;
                Effect::Confirmed
            }
            Message::Activate { id } => {
                notes.push((K::Caps, self.activate(id)?, None));
                Effect::Activated
            }
            Message::Valid { id } => Effect::Valid {
                valid: self.valid(id),
            },
            Message::Close { id } => {
                notes.extend(self.close(id).map(|pid| (K::Caps, pid, None)));
                Effect::Closed
            }
            Message::Stat { path, info } => Effect::Info {
                info: self.stat(&path, info)?,
            },
            Message::List { path, entries } => Effect::Entries {
                entries: self.list(&path, entries)?,
            },
            Message::VirtualFiles { logs, boot } => {
                let (files, directories) = crate::virtual_files::collect(self, &logs, &boot)?;
                Effect::VirtualFiles { files, directories }
            }
            Message::Snapshot {
                root_backend,
                root_read_only,
                custom,
            } => Effect::Snapshot {
                state: self.snapshot(root_backend, root_read_only, custom),
            },
            Message::ResolveEdits { pid, edits } => {
                let (prefix, edits) = self.resolve_edits(pid, edits)?;
                Effect::ResolvedEdits { prefix, edits }
            }
        };
        let events = notes
            .into_iter()
            .map(|(kind, pid, result)| self.event(kind, pid, result));
        Ok(std::iter::once(effect).chain(events).collect())
    }

    fn save(&self) -> MachineState {
        MachineState {
            processes: self.processes.clone(),
            home: self.home.clone(),
            mounts: contract::save_mounts(&self.mounts),
            services: self.services.clone(),
            sequence: self.sequence,
            programs: self.programs.iter().cloned().collect(),
        }
    }

    fn restore(state: MachineState) -> Result<Self, Self::Error> {
        Ok(Self {
            processes: state.processes,
            home: state.home,
            mounts: contract::restored_mounts(state.mounts),
            services: state.services,
            sequence: state.sequence,
            programs: state.programs.into_iter().collect(),
        })
    }
}

topsi_core::export!(Machine);

impl Machine {
    fn event(&mut self, kind: K, pid: u32, result: Option<Exit>) -> Effect {
        self.sequence = self.sequence.wrapping_add(1);
        Effect::Event {
            event: SystemEvent {
                sequence: self.sequence,
                pid,
                kind,
                result,
            },
        }
    }
}
