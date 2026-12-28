use os_contracts::complete;
use os_contracts::os::types::types::{Error, Id, Terminal, Window};

wit_bindgen::generate!({
    path: "build/wit",
    world: "module:display/display",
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
