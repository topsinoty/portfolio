use os_contracts::complete;
use os_contracts::os::types::types::{Error, Id, Terminal, Window};

wit_bindgen::generate!({
    inline: "package os:display-service; world service { import os:presentation/presentation@0.4.1; export os:display/display@0.4.0; }",
    path: "../../os/share/contracts/wit",
    world: "os:display-service/service",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

struct Display;

impl exports::os::display::display::Guest for Display {
    fn present(
        focused: Option<Id>,
        terminals: Vec<Terminal>,
        windows: Vec<Window>,
    ) -> Result<(), Error> {
        complete(&windows, &terminals, focused.as_ref())?;
        os::presentation::presentation::show(focused.as_deref(), &terminals, &windows)
    }
}

export!(Display);
