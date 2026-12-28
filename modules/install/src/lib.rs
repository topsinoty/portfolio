use os_contracts::os::types::types::Error;

wit_bindgen::generate!({
    inline: "package os:install-program; world program { import os:files/files@0.4.0; import os:packages/packages@0.4.0; export os:program/program@0.4.0; }",
    path: "../../os/share/contracts/wit",
    world: "os:install-program/program",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use os::files::files;
use os::packages::packages;

pub const DONE: i32 = 0;
pub const REFUSED: i32 = 1;
pub const USAGE: i32 = 2;

struct Install;

/// D05: installation is an ordinary program. It reads an artifact the caller names and hands it to Packages, which
/// verifies and retains it; nothing here bypasses admission.
impl exports::os::program::program::Guest for Install {
    fn run(arguments: Vec<String>) -> Result<i32, Error> {
        let [path] = arguments.as_slice() else {
            return Ok(USAGE);
        };
        let installed = files::read(path).and_then(|artifact| packages::install(&artifact));
        Ok(if installed.is_ok() { DONE } else { REFUSED })
    }
}

export!(Install);
