use crate::effect::{Device, SystemEvent, SystemState};
use crate::mount_list::{CustomMount, MountRecord};
use crate::paths::Target;
use crate::services::InterfaceState;
use crate::virtual_files::VirtualFile;
use crate::wit;

impl From<SystemEvent> for wit::SystemEvent {
    fn from(value: SystemEvent) -> Self {
        Self {
            sequence: value.sequence,
            pid: value.pid,
            kind: value.kind.into(),
            result: value.result.map(Into::into),
        }
    }
}

impl From<wit::CustomMount> for CustomMount {
    fn from(value: wit::CustomMount) -> Self {
        Self {
            path: value.path,
            backend: value.backend,
            read_only: value.read_only,
        }
    }
}

impl From<Target> for wit::Target {
    fn from(value: Target) -> Self {
        Self {
            prefix: value.prefix,
            path: value.path,
            generated: value.generated,
        }
    }
}

impl From<VirtualFile> for wit::VirtualFile {
    fn from(value: VirtualFile) -> Self {
        Self {
            path: value.path,
            bytes: value.bytes,
        }
    }
}

impl From<SystemState> for wit::SystemState {
    fn from(value: SystemState) -> Self {
        Self {
            sequence: value.sequence,
            processes: value.processes.into_iter().map(Into::into).collect(),
            interfaces: value
                .interfaces
                .into_iter()
                .map(|item: InterfaceState| wit::InterfaceState {
                    name: item.name,
                    version: item.version,
                    provider: item.provider,
                    access: item.access.into(),
                    pids: item.pids,
                    device: item.device,
                })
                .collect(),
            devices: value
                .devices
                .into_iter()
                .map(|item: Device| wit::Device {
                    name: item.name,
                    pids: item.pids,
                })
                .collect(),
            mounts: value
                .mounts
                .into_iter()
                .map(|item: MountRecord| wit::MountRecord {
                    path: item.path,
                    source: item.source,
                    writable: item.writable,
                })
                .collect(),
        }
    }
}
