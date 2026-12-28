use os_contracts::os::types::types::{Error, Snapshot};

wit_bindgen::generate!({
    inline: "package os:reset-program; world program { import os:session/session@0.4.0; export os:program/program@0.4.0; }",
    path: "../../os/share/contracts/wit",
    world: "os:reset-program/program",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use os::session::session;

pub const DONE: i32 = 0;
pub const REFUSED: i32 = 1;
pub const USAGE: i32 = 2;

struct Reset;

/// D05: reset is an ordinary program. It commits an empty desktop over the current files; the desktop reads the
/// session back once the command ends.
impl exports::os::program::program::Guest for Reset {
    fn run(arguments: Vec<String>) -> Result<i32, Error> {
        if !arguments.is_empty() {
            return Ok(USAGE);
        }
        let empty = Snapshot {
            revision: String::new(),
            files_revision: String::new(),
            windows: Vec::new(),
            terminals: Vec::new(),
            focused: None,
        };
        Ok(if session::save(&empty).is_ok() {
            DONE
        } else {
            REFUSED
        })
    }
}

export!(Reset);
