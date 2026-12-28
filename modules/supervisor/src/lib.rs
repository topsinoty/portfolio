pub mod watch;

use std::cell::RefCell;

use os_contracts::os::types::types::{Contract, End, Error, Id, State};

wit_bindgen::generate!({
    inline: "package os:supervisor-service; world service { import os:process/process@0.4.1; import os:loader/loader@0.4.0; import os:journal/journal@0.4.0; export os:supervisor/supervisor@0.4.1; }",
    path: "../../os/share/contracts/wit",
    world: "os:supervisor-service/service",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use os::journal::journal;
use os::loader::loader;
use os::process::process;

thread_local! {
    static WATCHES: RefCell<watch::Watches> = RefCell::new(watch::Watches::default());
}

/// The supervisor's imports, each checked by the kernel against the grants policy approves for its role.
struct Imports;

impl watch::Port for Imports {
    fn inspect(&mut self, target: &str) -> Result<State, Error> {
        process::inspect(target)
    }
    fn suspend(&mut self, target: &str) -> Result<(), Error> {
        process::suspend(target)
    }
    fn kill(&mut self, process: &str) -> Result<(), Error> {
        process::kill(process)
    }
    fn wait(&mut self, process: &str) -> Result<End, Error> {
        process::wait(process).map(|found| found.end)
    }
    fn require(&mut self, role: &Contract) -> Result<Id, Error> {
        loader::require(role)
    }
    fn locate(&mut self, instance: &str) -> Result<Id, Error> {
        loader::locate(instance)
    }
    fn record(&mut self, detail: &str) -> Result<(), Error> {
        journal::record("supervisor", detail)
    }
}

struct Supervisor;

impl exports::os::supervisor::supervisor::Guest for Supervisor {
    fn watch(interval: u64, process: Id, role: Option<Contract>) -> Result<Id, Error> {
        let origin = process::origin()?;
        WATCHES.with_borrow_mut(|watches| {
            watches.watch(
                &origin.process,
                origin.tick,
                &process,
                interval,
                role,
                &mut Imports,
            )
        })
    }

    fn progress(watch: Id) -> Result<(), Error> {
        let origin = process::origin()?;
        WATCHES.with_borrow_mut(|watches| watches.progress(&origin.process, origin.tick, &watch))
    }

    fn unwatch(watch: Id) -> Result<(), Error> {
        let origin = process::origin()?;
        WATCHES.with_borrow_mut(|watches| watches.unwatch(&origin.process, &watch))
    }

    fn investigate() -> Result<(), Error> {
        let tick = process::origin()?.tick;
        WATCHES.with_borrow_mut(|watches| watches.investigate(tick, &mut Imports))
    }
}

export!(Supervisor);
