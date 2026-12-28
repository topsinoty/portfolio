use std::collections::BTreeMap;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use os_contracts::os::types::types::{Error, Id, Ids, Manifest, Reason};
use os_contracts::rejected;

/// The one storage key holding every installation, so each change is a single Put.
pub const INSTALLED: &str = "packages/installed";

/// What Packages calls: the loader's own contract and the storage facility.
pub trait Host {
    fn inspect(&mut self, artifact: &[u8]) -> Result<(Id, Manifest), Error>;
    fn load(&mut self, artifact: &[u8]) -> Result<Id, Error>;
    fn activate(&mut self, module: &str) -> Result<Id, Error>;
    fn unload(&mut self, module: &str) -> Result<(), Error>;
    fn get(&mut self, key: &str) -> Result<Option<Vec<u8>>, Error>;
    fn put(&mut self, data: &[u8], key: &str) -> Result<(), Error>;
}

/// Installed module IDs and their retained bytes, stored as JSON from ID to base64 in ID order.
type Records = BTreeMap<Id, String>;

fn records(host: &mut dyn Host) -> Result<Records, Error> {
    match host.get(INSTALLED)? {
        Some(bytes) => serde_json::from_slice(&bytes).map_err(|_| rejected(Reason::Invalid)),
        None => Ok(Records::new()),
    }
}

fn commit(host: &mut dyn Host, records: &Records) -> Result<(), Error> {
    let bytes = serde_json::to_vec(records).map_err(|_| rejected(Reason::Invalid))?;
    host.put(&bytes, INSTALLED)
}

fn retained(host: &mut dyn Host, module: &str) -> Result<Vec<u8>, Error> {
    let found = records(host)?.remove(module);
    let encoded = found.ok_or_else(|| rejected(Reason::Missing))?;
    STANDARD
        .decode(encoded)
        .map_err(|_| rejected(Reason::Invalid))
}

/// S02: verify through the loader's Inspect, then retain with one Put. Nothing is staged, granted or run.
pub fn install(host: &mut dyn Host, artifact: &[u8]) -> Result<Id, Error> {
    let (module, _) = host.inspect(artifact)?;
    let mut installed = records(host)?;
    if !installed.contains_key(&module) {
        installed.insert(module.clone(), STANDARD.encode(artifact));
        commit(host, &installed)?;
    }
    Ok(module)
}

pub fn list(host: &mut dyn Host) -> Result<Ids, Error> {
    Ok(records(host)?.into_keys().collect())
}

/// S03: the manifest of the retained bytes, verified again before it is returned.
pub fn describe(host: &mut dyn Host, module: &str) -> Result<Manifest, Error> {
    let bytes = retained(host, module)?;
    let (verified, manifest) = host.inspect(&bytes)?;
    if verified == module {
        Ok(manifest)
    } else {
        Err(rejected(Reason::Invalid))
    }
}

/// S03: stage the retained bytes, which must still be this module, and request activation. A failure leaves the
/// installation as it was.
pub fn start(host: &mut dyn Host, module: &str) -> Result<Id, Error> {
    let bytes = retained(host, module)?;
    let staged = host.load(&bytes)?;
    if staged != module {
        return Err(rejected(Reason::Invalid));
    }
    host.activate(&staged)
}

/// S03: live use refuses with BUSY through the loader's Unload. Otherwise the record and its bytes are released.
pub fn remove(host: &mut dyn Host, module: &str) -> Result<(), Error> {
    let mut installed = records(host)?;
    if installed.remove(module).is_none() {
        return Err(rejected(Reason::Missing));
    }
    match host.unload(module) {
        Err(Error::Rejected(refused)) if refused.reason == Reason::Missing => {}
        other => other?,
    }
    commit(host, &installed)
}
