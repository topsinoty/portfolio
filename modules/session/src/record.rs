use os_contracts::os::types::types::{Error, Reason, Snapshot};
use os_contracts::{complete, rejected};
use sha2::{Digest, Sha256};

/// The pin of a record with its own revision left empty.
fn pin(snapshot: &Snapshot) -> Result<String, Error> {
    let unpinned = Snapshot {
        revision: String::new(),
        ..snapshot.clone()
    };
    let body = serde_json::to_vec(&unpinned).map_err(|_| rejected(Reason::Invalid))?;
    let digest = Sha256::digest(&body);
    Ok(format!(
        "sha256:{}",
        digest
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>()
    ))
}

/// S11: the record to commit, checked and bound to the file checkpoint it was taken with.
pub fn commit(snapshot: Snapshot, files_revision: String) -> Result<Vec<u8>, Error> {
    complete(
        &snapshot.windows,
        &snapshot.terminals,
        snapshot.focused.as_ref(),
    )?;
    let mut bound = Snapshot {
        files_revision,
        ..snapshot
    };
    bound.revision = pin(&bound)?;
    serde_json::to_vec(&bound).map_err(|_| rejected(Reason::Invalid))
}

/// D04: a stored record is exposed only if it parses, still matches its pin and describes a whole desktop.
pub fn read(bytes: &[u8]) -> Result<Snapshot, Error> {
    let snapshot: Snapshot =
        serde_json::from_slice(bytes).map_err(|_| rejected(Reason::Invalid))?;
    complete(
        &snapshot.windows,
        &snapshot.terminals,
        snapshot.focused.as_ref(),
    )?;
    if pin(&snapshot)? == snapshot.revision {
        Ok(snapshot)
    } else {
        Err(rejected(Reason::Invalid))
    }
}
