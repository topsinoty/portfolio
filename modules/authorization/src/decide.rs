use std::collections::{BTreeMap, BTreeSet};

use os_contracts::os::types::types::{Error, Id, Reason, Right};
use os_contracts::rejected;
use toml::{Table, Value};

/// The rights this service approves on request, from its own rules.
pub fn rules(source: &str) -> Result<BTreeSet<(Id, Id)>, Error> {
    let invalid = || rejected(Reason::Invalid);
    let table = source.parse::<Table>().map_err(|_| invalid())?;
    let allow = table
        .get("allow")
        .and_then(Value::as_array)
        .ok_or_else(invalid)?;
    allow
        .iter()
        .map(|entry| {
            let field = |key: &str| entry.get(key).and_then(Value::as_str).map(str::to_owned);
            field("target").zip(field("action")).ok_or_else(invalid)
        })
        .collect()
}

/// S04, I02: a process requests only for itself, and only a right the rules approve goes to the kernel.
pub fn admit(rules: &BTreeSet<(Id, Id)>, caller: &str, right: &Right) -> Result<bool, Error> {
    if right.subject != caller {
        return Err(rejected(Reason::Denied));
    }
    Ok(rules.contains(&(right.target.clone(), right.action.clone())))
}

/// S04: only the process a grant was issued to may withdraw it.
pub fn withdrawable(issued: &BTreeMap<Id, Id>, caller: &str, grant: &str) -> Result<(), Error> {
    match issued.get(grant) {
        Some(subject) if subject == caller => Ok(()),
        Some(_) => Err(rejected(Reason::Denied)),
        None => Err(rejected(Reason::Missing)),
    }
}
