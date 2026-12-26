mod enums;
mod files;
mod machine;
mod records;
mod saved;
mod views;

use crate::{Machine, files_wit, wit};
use topsi_core::Package;

pub struct Kernel(Machine);

pub struct Volume(crate::files::Files);

impl Package for Kernel {
    type Config = wit::Config;
    type Message = wit::Message;
    type Effect = wit::Effect;
    type State = wit::MachineState;
    type Error = String;

    fn new(config: wit::Config) -> Result<Self, String> {
        <Machine as Package>::new(machine::config(config)).map(Self)
    }

    fn step(&mut self, value: wit::Message) -> Result<Vec<wit::Effect>, String> {
        Ok(self
            .0
            .step(machine::message(value))?
            .into_iter()
            .map(machine::effect)
            .collect())
    }

    fn save(&self) -> wit::MachineState {
        saved::state(self.0.save())
    }

    fn restore(state: wit::MachineState) -> Result<Self, String> {
        <Machine as Package>::restore(saved::restored(state)).map(Self)
    }
}

impl Package for Volume {
    type Config = files_wit::FilesState;
    type Message = files_wit::FilesMessage;
    type Effect = files_wit::FilesEffect;
    type State = files_wit::FilesState;
    type Error = &'static str;

    fn new(config: files_wit::FilesState) -> Result<Self, Self::Error> {
        <crate::files::Files as Package>::new(files::restored(config)).map(Self)
    }

    fn step(
        &mut self,
        value: files_wit::FilesMessage,
    ) -> Result<Vec<files_wit::FilesEffect>, Self::Error> {
        Ok(self
            .0
            .step(files::message(value))?
            .into_iter()
            .map(files::effect)
            .collect())
    }

    fn save(&self) -> files_wit::FilesState {
        files::state(self.0.save())
    }

    fn restore(state: files_wit::FilesState) -> Result<Self, Self::Error> {
        <crate::files::Files as Package>::restore(files::restored(state)).map(Self)
    }
}

#[cfg(test)]
mod tests {
    use super::{files, saved};
    use crate::Machine;
    use crate::contract::{Config, Message};
    use crate::files::{Change, IndexedFile, State};
    use crate::model::{Executable, Grants, ProgramKind, Start};
    use topsi_core::Package;
    use topsi_core::system::Backend;

    fn json(value: &impl serde::Serialize) -> String {
        serde_json::to_string(value).unwrap_or_else(|error| panic!("{error}"))
    }

    #[test]
    fn machine_state_survives_the_interface() {
        let mut machine = <Machine as Package>::new(Config {
            layout: crate::layout::LayoutConfig {
                root: "/".into(),
                config_dir: "~/.config".into(),
                state_dir: "~/.local/state".into(),
                apps_dir: "~/.local/state/apps".into(),
                user: "visitor".into(),
            },
            version: "1".into(),
            now: 0.0,
        })
        .unwrap_or_else(|error| panic!("{error}"));
        machine
            .step(Message::Register { name: "sh".into() })
            .unwrap_or_else(|error| panic!("{error}"));
        machine
            .step(Message::Spawn {
                executable: Executable {
                    name: "sh".into(),
                    package: "shell".into(),
                    version: "1".into(),
                    kind: ProgramKind::Session,
                    memory: Some("8MB".into()),
                },
                start: Start {
                    grants: Grants {
                        read: vec!["/".into()],
                        uses: Some(vec!["workspace@1".into()]),
                        ..Grants::default()
                    },
                    caller: 1,
                    started_at: 1.0,
                    cwd: Some("/".into()),
                    args: vec!["-i".into()],
                    window: None,
                    stdio: crate::model::Stdio::Inherit,
                },
                now: 1.0,
            })
            .unwrap_or_else(|error| panic!("{error}"));
        let before = machine.save();
        assert!(json(&before).contains("workspace@1"));
        assert_eq!(
            json(&saved::restored(saved::state(before.clone()))),
            json(&before)
        );
    }

    #[test]
    fn files_state_survives_the_interface() {
        let state = || State {
            index: vec![IndexedFile {
                path: "/a".into(),
                size: 3,
            }],
            directories: vec!["/d".into()],
            kept: Some("/s".into()),
            changes: vec![
                Change::Write {
                    path: "/b".into(),
                    value: vec![1, 2],
                },
                Change::Remove { path: "/a".into() },
            ],
            revision: 4,
            read_only: true,
            error: Some("e".into()),
            backend: Backend::Opfs,
            reason: None,
        };
        assert_eq!(
            json(&files::restored(files::state(state()))),
            json(&state())
        );
    }
}
