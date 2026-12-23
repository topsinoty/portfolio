mod boundary;
mod contract;
mod control;
mod effect;
pub mod files;
pub use effect::{EventKind, SystemEvent};
mod leases;
mod model;
mod mount_list;
mod package;
mod paths;
mod process;
mod services;
mod virtual_files;
mod watchdog;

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

wit_bindgen::generate!({
    path: ["../../os/share/interfaces/core@1.wit", "../../os/share/interfaces/os@1.wit"],
    world: "topsi:os/kernel",
    with: { "topsi:core/types@1.0.0": topsi_core::wit::types },
    generate_all,
});

use exports::topsi::os::files as files_wit;
use exports::topsi::os::os as wit;

struct Exported;

mod machine_export {
    use crate::exports::topsi::os::os;
    topsi_core::component!(crate::boundary::Kernel, os, in crate::Exported);
}

mod files_export {
    use crate::exports::topsi::os::files;
    topsi_core::component!(crate::boundary::Volume, files, in crate::Exported);
}

export!(Exported);
