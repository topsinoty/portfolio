use std::collections::BTreeSet;

use os_contracts::os::types::types::{Contract, Import, Limits, Manifest, Need};
use os_kernel::{Outcome, Reason, reject};
use toml::{Table, Value};

fn invalid<T>() -> Outcome<T> {
    reject(Reason::Invalid)
}

/// The table's keys, which must be exactly the allowed ones (profile: unknown fields are rejected).
fn table<'a>(value: &'a Value, keys: &[&str], optional: &[&str]) -> Outcome<&'a Table> {
    let Some(found) = value.as_table() else {
        return invalid();
    };
    let present: BTreeSet<&str> = found.keys().map(String::as_str).collect();
    let required: BTreeSet<&str> = keys.iter().copied().collect();
    if !required.is_subset(&present)
        || !present
            .iter()
            .all(|key| required.contains(key) || optional.contains(key))
    {
        return invalid();
    }
    Ok(found)
}

fn text(table: &Table, key: &str) -> Outcome<String> {
    match table.get(key).and_then(Value::as_str) {
        Some(found) if !found.is_empty() => Ok(found.to_owned()),
        _ => invalid(),
    }
}

fn amount(table: &Table, key: &str) -> Outcome<u64> {
    match table.get(key).and_then(Value::as_integer) {
        Some(found) if found > 0 => Ok(found.unsigned_abs()),
        _ => invalid(),
    }
}

fn list<'a>(table: &'a Table, key: &str) -> Outcome<&'a [Value]> {
    table
        .get(key)
        .and_then(Value::as_array)
        .map_or_else(invalid, |items| Ok(items.as_slice()))
}

fn contract(value: &Value) -> Outcome<Contract> {
    let found = table(value, &["service", "version", "pin"], &[])?;
    Ok(Contract {
        service: text(found, "service")?,
        version: text(found, "version")?,
        pin: text(found, "pin")?,
    })
}

/// M01: one profile, the image pin, unique aliases, distinct exports and needs, positive limits.
pub fn parse(bytes: &[u8]) -> Outcome<Manifest> {
    let Ok(source) = std::str::from_utf8(bytes) else {
        return invalid();
    };
    let Ok(root) = source.parse::<Table>() else {
        return invalid();
    };
    let root = Value::Table(root);
    let top = table(
        &root,
        &[
            "name",
            "version",
            "profile",
            "image-pin",
            "imports",
            "exports",
            "needs",
            "limits",
        ],
        &[],
    )?;
    let mut imports = Vec::new();
    for item in list(top, "imports")? {
        let found = table(item, &["alias", "contract", "optional"], &[])?;
        let Some(optional) = found.get("optional").and_then(Value::as_bool) else {
            return invalid();
        };
        let Some(inner) = found.get("contract") else {
            return invalid();
        };
        imports.push(Import {
            alias: text(found, "alias")?,
            contract: contract(inner)?,
            optional,
        });
    }
    let exports = list(top, "exports")?
        .iter()
        .map(contract)
        .collect::<Outcome<Vec<_>>>()?;
    let needs = list(top, "needs")?
        .iter()
        .map(|item| {
            table(item, &["target", "action"], &[]).and_then(|found| {
                Ok(Need {
                    target: text(found, "target")?,
                    action: text(found, "action")?,
                })
            })
        })
        .collect::<Outcome<Vec<_>>>()?;
    let Some(limits) = top.get("limits") else {
        return invalid();
    };
    let limits = table(
        limits,
        &["memory-bytes", "threads", "outstanding-calls"],
        &[],
    )?;
    let limits = Limits {
        memory_bytes: amount(limits, "memory-bytes")?,
        threads: amount(limits, "threads")?,
        outstanding_calls: amount(limits, "outstanding-calls")?,
    };
    let aliases: BTreeSet<&str> = imports.iter().map(|import| import.alias.as_str()).collect();
    let exported: BTreeSet<(&str, &str)> = exports
        .iter()
        .map(|export| (export.service.as_str(), export.version.as_str()))
        .collect();
    let needed: BTreeSet<(&str, &str)> = needs
        .iter()
        .map(|need| (need.target.as_str(), need.action.as_str()))
        .collect();
    if aliases.len() != imports.len()
        || exported.len() != exports.len()
        || needed.len() != needs.len()
    {
        return invalid();
    }
    Ok(Manifest {
        name: text(top, "name")?,
        version: text(top, "version")?,
        profile: text(top, "profile")?,
        image_pin: text(top, "image-pin")?,
        imports,
        exports,
        needs,
        limits,
    })
}
