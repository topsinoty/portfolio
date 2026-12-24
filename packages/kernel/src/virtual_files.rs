use crate::Machine;
use crate::Result;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct VirtualFile {
    pub path: String,
    pub bytes: Vec<u8>,
}

pub fn collect(machine: &Machine) -> Result<(Vec<VirtualFile>, Vec<String>)> {
    let mut files = Vec::new();
    for process in machine.ps() {
        let prefix = format!("/proc/{}/", process.info.pid);
        let cmdline = [process.info.name.as_str()]
            .into_iter()
            .chain(process.info.args.iter().map(String::as_str))
            .collect::<Vec<_>>()
            .join(" ");
        files.push(VirtualFile {
            path: format!("{prefix}cmdline"),
            bytes: cmdline.into_bytes(),
        });
        let mut status = serde_json::to_value(&process.info).map_err(|_| "INVALID_JSON")?;
        if let Some(fields) = status.as_object_mut() {
            fields.insert("handles".to_string(), serde_json::json!(&process.handles));
        }
        files.push(VirtualFile {
            path: format!("{prefix}status"),
            bytes: serde_jcs::to_vec(&status).map_err(|_| "INVALID_JSON")?,
        });
        let mut caps = serde_json::json!({
            "handles": &process.handles,
            "timers": process.info.timers,
        });
        if let (Some(window), Some(fields)) = (process.info.window.as_ref(), caps.as_object_mut()) {
            fields.insert("window".to_string(), serde_json::json!(window));
        }
        files.push(VirtualFile {
            path: format!("{prefix}caps"),
            bytes: serde_jcs::to_vec(&caps).map_err(|_| "INVALID_JSON")?,
        });
    }
    let interfaces = machine.services.snapshot().collect::<Vec<_>>();
    for interface in &interfaces {
        files.push(VirtualFile {
            path: format!("/sys/interfaces/{}", interface.name),
            bytes: serde_jcs::to_vec(interface).map_err(|_| "INVALID_JSON")?,
        });
    }
    let mut devices = std::collections::BTreeMap::<String, Vec<u32>>::new();
    for interface in interfaces {
        if let Some(device) = interface.device {
            devices.insert(device, interface.pids);
        }
    }
    for (name, pids) in devices {
        let device = serde_json::json!({ "name": &name, "pids": pids });
        files.push(VirtualFile {
            path: format!("/dev/{name}"),
            bytes: serde_jcs::to_vec(&device).map_err(|_| "INVALID_JSON")?,
        });
    }
    files.push(VirtualFile {
        path: "/dev/null".to_string(),
        bytes: Vec::new(),
    });
    files.push(VirtualFile {
        path: "/var/log/system.log".to_string(),
        bytes: machine.journal_text().into_bytes(),
    });
    Ok((
        files,
        vec!["/sys/interfaces".to_string(), "/proc".to_string()],
    ))
}

impl Machine {
    fn journal_text(&self) -> String {
        self.journal
            .iter()
            .map(|(_, line)| line.as_str())
            .collect::<Vec<_>>()
            .join("\n")
    }
}

#[cfg(test)]
mod tests {
    use crate::Machine;
    use crate::contract::{Config, Message};
    use crate::effect::Effect;
    use crate::layout::LayoutConfig;
    use topsi_core::Package;

    fn machine() -> Machine {
        <Machine as Package>::new(Config {
            layout: LayoutConfig {
                root: "/".into(),
                config_dir: "~/.config".into(),
                state_dir: "~/.local/state".into(),
                apps_dir: "~/.local/state/apps".into(),
                user: "visitor".into(),
            },
            version: "1".into(),
            now: 0.0,
        })
        .unwrap_or_else(|error| panic!("{error}"))
    }

    fn write(machine: &mut Machine, line: &str) -> u32 {
        let effects = machine
            .step(Message::Journal { line: line.into() })
            .unwrap_or_else(|error| panic!("{error}"));
        match effects.first() {
            Some(Effect::Journaled { sequence }) => *sequence,
            _ => panic!("expected a journal sequence"),
        }
    }

    #[test]
    fn journal_numbers_lines_and_keeps_the_newest() {
        let mut machine = machine();
        assert_eq!(write(&mut machine, "first"), 1);
        assert_eq!(write(&mut machine, "second"), 2);
        for index in 0..crate::JOURNAL_LINES {
            write(&mut machine, &format!("line {index}"));
        }
        let (files, _) = super::collect(&machine).unwrap_or_else(|error| panic!("{error}"));
        let log = files
            .iter()
            .find(|file| file.path == "/var/log/system.log")
            .map(|file| String::from_utf8_lossy(&file.bytes).into_owned())
            .unwrap_or_default();
        assert!(!log.contains("second"));
        assert!(log.ends_with(&format!("line {}", crate::JOURNAL_LINES - 1)));
    }
}
