pub mod record;

use os_contracts::os::types::types::{Error, Snapshot};

wit_bindgen::generate!({
    path: "build/wit",
    world: "module:session/session",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use os::files::files;
use os::storage::storage;

const COMMITTED: &str = "session/committed";

struct Session;

impl exports::os::session::session::Guest for Session {
    /// One Put is the commit: a failure before it leaves the previous record and its retained checkpoint in place.
    fn save(snapshot: Snapshot) -> Result<(), Error> {
        let checkpoint = files::checkpoint()?;
        storage::put(&record::commit(snapshot, checkpoint)?, COMMITTED)
    }

    /// The files are restored to the record's checkpoint before the record is returned.
    fn restore() -> Result<Option<Snapshot>, Error> {
        let Some(bytes) = storage::get(COMMITTED)? else {
            return Ok(None);
        };
        let snapshot = record::read(&bytes)?;
        files::restore(&snapshot.files_revision)?;
        Ok(Some(snapshot))
    }
}

export!(Session);
