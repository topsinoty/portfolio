use crate::Machine;
use crate::effect::{Device, SystemState};
use serde::{Deserialize, Serialize};
use tsify::Tsify;

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct CustomMount {
    pub path: String,
    pub backend: String,
    pub read_only: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct MountRecord {
    pub path: String,
    pub source: String,
    pub writable: bool,
    pub exportable: bool,
}

pub fn collect(
    home: String,
    root_backend: String,
    root_read_only: bool,
    custom: Vec<CustomMount>,
    generated: Vec<String>,
) -> Vec<MountRecord> {
    let mut mounts = vec![MountRecord {
        path: "/".to_string(),
        source: format!("release + {root_backend}"),
        writable: !root_read_only,
        exportable: true,
    }];
    for path in [home, "/usr/src".to_string()] {
        mounts.push(MountRecord {
            path,
            source: root_backend.clone(),
            writable: !root_read_only,
            exportable: false,
        });
    }
    for path in generated {
        mounts.push(MountRecord {
            source: if path == "/var/log" { "tab" } else { "kernel" }.to_string(),
            path,
            writable: false,
            exportable: false,
        });
    }
    mounts.extend(custom.into_iter().map(|mount| MountRecord {
        path: mount.path,
        source: mount.backend,
        writable: !mount.read_only,
        exportable: false,
    }));
    mounts
}

impl Machine {
    pub fn snapshot(
        &self,
        root_backend: String,
        root_read_only: bool,
        custom: Vec<CustomMount>,
    ) -> SystemState {
        let mut interfaces: Vec<_> = self.services.snapshot().collect();
        let devices = interfaces
            .iter_mut()
            .filter_map(|item| {
                item.device.take().map(|name| Device {
                    name,
                    pids: item.pids.clone(),
                })
            })
            .collect();
        SystemState {
            sequence: self.sequence,
            processes: self.ps(),
            devices,
            interfaces,
            mounts: collect(
                self.home.clone(),
                root_backend,
                root_read_only,
                custom,
                self.generated(),
            ),
        }
    }
}
