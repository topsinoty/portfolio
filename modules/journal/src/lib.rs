use std::cell::RefCell;
use std::collections::VecDeque;

use os_contracts::os::types::types::{Error, Id};

wit_bindgen::generate!({
    inline: "package os:journal-service; world service { import os:process/process@0.4.1; export os:journal/journal@0.4.0; }",
    path: "../../os/share/contracts/wit",
    world: "os:journal-service/service",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

/// Retention: the newest entries are kept and the oldest dropped once the log is full (S10).
pub const RETENTION: usize = 1024;

/// One observation, stamped by the kernel with its origin and acceptance tick.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Entry {
    pub origin: Id,
    pub tick: u64,
    pub category: Id,
    pub detail: String,
}

thread_local! {
    static LOG: RefCell<VecDeque<Entry>> = const { RefCell::new(VecDeque::new()) };
}

pub fn append(entry: Entry) {
    LOG.with_borrow_mut(|log| {
        if log.len() >= RETENTION {
            log.pop_front();
        }
        log.push_back(entry);
    });
}

pub fn entries() -> Vec<Entry> {
    LOG.with_borrow(|log| log.iter().cloned().collect())
}

struct Journal;

impl exports::os::journal::journal::Guest for Journal {
    fn record(category: Id, detail: String) -> Result<(), Error> {
        let origin = os::process::process::origin()?;
        append(Entry {
            origin: origin.process,
            tick: origin.tick,
            category,
            detail,
        });
        Ok(())
    }
}

export!(Journal);
