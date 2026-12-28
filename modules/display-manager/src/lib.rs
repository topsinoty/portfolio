pub mod command;
pub mod desk;

use std::cell::RefCell;

use os_contracts::os::types::types::Reason;
use os_contracts::os::types::types::{Amount, Contract, Error, Id, Snapshot};
use os_contracts::rejected;

wit_bindgen::generate!({
    inline: "package os:display-manager-service; world service { import os:display/display@0.4.0; import os:session/session@0.4.0; import os:program/program@0.4.0; export os:display-manager/display-manager@0.4.2; }",
    path: "../../os/share/contracts/wit",
    world: "os:display-manager-service/service",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use os::display::display;
use os::program::program;
use os::session::session;

thread_local! {
    static DESK: RefCell<Option<Snapshot>> = const { RefCell::new(None) };
}

fn present(desk: &Snapshot) -> Result<(), Error> {
    display::present(desk.focused.as_deref(), &desk.terminals, &desk.windows)
}

/// Apply an action to the open desktop, commit it, then present it: the screen only ever draws a committed desktop.
/// A refused action changes nothing.
fn change<T>(action: impl FnOnce(&mut Snapshot) -> Result<T, Error>) -> Result<T, Error> {
    let mut desk = DESK
        .with_borrow(Clone::clone)
        .ok_or_else(|| rejected(Reason::Closed))?;
    let result = action(&mut desk)?;
    session::save(&desk)?;
    DESK.set(Some(desk.clone()));
    present(&desk)?;
    Ok(result)
}

struct DisplayManager;

impl exports::os::display_manager::display_manager::Guest for DisplayManager {
    /// D02, D03: the first frame is the restored session, or on first use an empty desktop that is committed at once.
    fn open_desktop() -> Result<(), Error> {
        let restored = session::restore()?;
        let desk = restored.clone().unwrap_or_else(desk::empty);
        present(&desk)?;
        if restored.is_none() {
            session::save(&desk)?;
        }
        DESK.set(Some(desk));
        Ok(())
    }
    fn open(role: Contract, terminal: bool) -> Result<Id, Error> {
        change(|desk| Ok(desk::open(desk, role, terminal)))
    }
    fn place(height: Amount, key: Id, width: Amount, x: i32, y: i32) -> Result<(), Error> {
        change(|desk| desk::place(desk, &key, (x, y, width, height)))
    }
    fn minimize(key: Id, minimized: bool) -> Result<(), Error> {
        change(|desk| desk::minimize(desk, &key, minimized))
    }
    fn focus(key: Id) -> Result<(), Error> {
        change(|desk| desk::focus(desk, &key))
    }
    fn close(key: Id) -> Result<(), Error> {
        change(|desk| desk::close(desk, &key))
    }
    fn draft(input: String, key: Id) -> Result<(), Error> {
        change(|desk| desk::draft(desk, &key, input))
    }
    /// S05, D05: the draft runs as one Program command. The desktop is read back from the session afterwards, so a
    /// command that commits the desktop, such as a reset, is what the screen shows.
    fn submit(key: Id) -> Result<(), Error> {
        let mut current = DESK
            .with_borrow(Clone::clone)
            .ok_or_else(|| rejected(Reason::Closed))?;
        let line = command::draft(&mut current, &key)?;
        let outcome = program::run(&command::arguments(&line));
        let mut desk = session::restore()?.unwrap_or_else(desk::empty);
        command::finish(&mut desk, &key, &line, &outcome);
        session::save(&desk)?;
        DESK.set(Some(desk.clone()));
        present(&desk)
    }
}

export!(DisplayManager);
