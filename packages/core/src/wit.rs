wit_bindgen::generate!({
    inline: "package topsi:bindings; world types { import topsi:core/types@1.0.0; }",
    path: "../../os/share/interfaces/core@1.wit",
    world: "topsi:bindings/types",
    generate_all,
    generate_unused_types: true,
});

pub use self::topsi::core::types;

use crate::system::{Backend, DirectoryEntry, FileInfo, FsStatus, Kind, Workspace};
use crate::watch::WatchPolicy;

pub fn count(value: usize) -> u32 {
    u32::try_from(value).unwrap_or(u32::MAX)
}

pub fn size(value: u32) -> usize {
    usize::try_from(value).unwrap_or(usize::MAX)
}

impl From<Kind> for types::Kind {
    fn from(value: Kind) -> Self {
        match value {
            Kind::Directory => Self::Directory,
            Kind::File => Self::File,
        }
    }
}

impl From<types::Kind> for Kind {
    fn from(value: types::Kind) -> Self {
        match value {
            types::Kind::Directory => Self::Directory,
            types::Kind::File => Self::File,
        }
    }
}

impl From<Backend> for types::Backend {
    fn from(value: Backend) -> Self {
        match value {
            Backend::Memory => Self::Memory,
            Backend::Http => Self::Http,
            Backend::Opfs => Self::Opfs,
            Backend::Indexeddb => Self::Indexeddb,
        }
    }
}

impl From<types::Backend> for Backend {
    fn from(value: types::Backend) -> Self {
        match value {
            types::Backend::Memory => Self::Memory,
            types::Backend::Http => Self::Http,
            types::Backend::Opfs => Self::Opfs,
            types::Backend::Indexeddb => Self::Indexeddb,
        }
    }
}

impl From<FileInfo> for types::FileInfo {
    fn from(value: FileInfo) -> Self {
        Self {
            type_: value.kind.into(),
            size: count(value.size),
        }
    }
}

impl From<types::FileInfo> for FileInfo {
    fn from(value: types::FileInfo) -> Self {
        Self {
            kind: value.type_.into(),
            size: size(value.size),
        }
    }
}

impl From<DirectoryEntry> for types::DirectoryEntry {
    fn from(value: DirectoryEntry) -> Self {
        Self {
            name: value.name,
            type_: value.kind.into(),
            size: count(value.size),
        }
    }
}

impl From<types::DirectoryEntry> for DirectoryEntry {
    fn from(value: types::DirectoryEntry) -> Self {
        Self {
            name: value.name,
            kind: value.type_.into(),
            size: size(value.size),
        }
    }
}

impl From<FsStatus> for types::FsStatus {
    fn from(value: FsStatus) -> Self {
        Self {
            backend: value.backend.into(),
            revision: value.revision,
            read_only: value.read_only,
            reason: value.reason,
            error: value.error,
            free_bytes: value.free_bytes,
            label: value.label,
        }
    }
}

impl From<types::FsStatus> for FsStatus {
    fn from(value: types::FsStatus) -> Self {
        Self {
            backend: value.backend.into(),
            revision: value.revision,
            read_only: value.read_only,
            reason: value.reason,
            error: value.error,
            free_bytes: value.free_bytes,
            label: value.label,
        }
    }
}

impl From<Workspace> for types::Workspace {
    fn from(value: Workspace) -> Self {
        Self {
            base_release: value.base_release,
            changes: value.changes,
            backend: value.backend.into(),
        }
    }
}

impl From<types::Workspace> for Workspace {
    fn from(value: types::Workspace) -> Self {
        Self {
            base_release: value.base_release,
            changes: value.changes,
            backend: value.backend.into(),
        }
    }
}

impl From<WatchPolicy> for types::WatchPolicy {
    fn from(value: WatchPolicy) -> Self {
        Self {
            interval: value.interval,
            deadline: value.deadline,
            budget: value.budget,
        }
    }
}

impl From<types::WatchPolicy> for WatchPolicy {
    fn from(value: types::WatchPolicy) -> Self {
        Self {
            interval: value.interval,
            deadline: value.deadline,
            budget: value.budget,
        }
    }
}
