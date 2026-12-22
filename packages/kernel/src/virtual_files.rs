use crate::Machine;
use crate::Result;
use serde::{Deserialize, Serialize};
use tsify::Tsify;

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[tsify(hashmap_as_object)]
pub struct VirtualFile {
    pub path: String,
    pub bytes: Vec<u8>,
}

pub fn collect(
    machine: &Machine,
    logs: &[String],
    boot: &[String],
) -> Result<(Vec<VirtualFile>, Vec<String>)> {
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
        bytes: logs.join("\n").into_bytes(),
    });
    if !boot.is_empty() {
        files.push(VirtualFile {
            path: "/var/log/boot.log".to_string(),
            bytes: boot.join("\n").into_bytes(),
        });
    }
    Ok((
        files,
        vec!["/sys/interfaces".to_string(), "/proc".to_string()],
    ))
}
