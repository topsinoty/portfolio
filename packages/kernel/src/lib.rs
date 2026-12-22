mod contract;
mod control;
mod effect;
pub mod files;
mod host_policy;
pub use effect::{EventKind, SystemEvent};
pub use host_policy::HostPolicy;
mod leases;
mod model;
mod mount_list;
mod package;
mod paths;
mod process;
mod services;
mod virtual_files;

const DENIED: &str = "PERMISSION_DENIED";
type Result<T> = std::result::Result<T, &'static str>;

use process::Processes;

pub struct Machine {
    processes: Processes,
    home: String,
    mounts: std::collections::BTreeSet<String>,
    services: services::Services,
    sequence: u32,
    programs: std::collections::BTreeSet<String>,
}

impl Machine {
    pub fn new(home: String, version: String, now: f64) -> Self {
        Self {
            processes: Processes::new(version, now),
            home,
            mounts: std::collections::BTreeSet::new(),
            services: services::Services::default(),
            sequence: 0,
            programs: std::collections::BTreeSet::new(),
        }
    }
}
