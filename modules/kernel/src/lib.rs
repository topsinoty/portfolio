mod boundary;
mod contract;
mod control;
mod effect;
pub mod files;
mod layout;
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

const JOURNAL_LINES: usize = 1000;
const DENIED: &str = "PERMISSION_DENIED";
type Result<T> = std::result::Result<T, &'static str>;

use process::Processes;

pub struct Machine {
    processes: Processes,
    layout: layout::Layout,
    journal: std::collections::VecDeque<(u32, String)>,
    mounts: std::collections::BTreeSet<String>,
    services: services::Services,
    sequence: u32,
    programs: std::collections::BTreeSet<String>,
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
