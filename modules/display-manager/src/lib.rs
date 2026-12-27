use os_contracts::os::types::types::{Error, Snapshot};

wit_bindgen::generate!({
    inline: "package os:display-manager-service; world service { import os:display/display@0.4.0; import os:session/session@0.4.0; export os:display-manager/display-manager@0.4.0; }",
    path: "../../os/share/contracts/wit",
    world: "os:display-manager-service/service",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use os::display::display;
use os::session::session;

struct DisplayManager;

impl exports::os::display_manager::display_manager::Guest for DisplayManager {
    /// D02, D03: the first frame is the restored session, or on first use an empty desktop that is committed at once.
    fn open_desktop() -> Result<(), Error> {
        let restored = session::restore()?;
        let desktop = restored.clone().unwrap_or_else(|| Snapshot {
            revision: String::new(),
            files_revision: String::new(),
            windows: Vec::new(),
            terminals: Vec::new(),
            focused: None,
        });
        display::present(
            desktop.focused.as_deref(),
            &desktop.terminals,
            &desktop.windows,
        )?;
        if restored.is_none() {
            session::save(&desktop)?;
        }
        Ok(())
    }
}

export!(DisplayManager);
