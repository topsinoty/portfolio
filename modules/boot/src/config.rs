use std::collections::BTreeSet;

use os_kernel::{Capacity, Contract, Id, Limits, Outcome, Reason, reject};
use os_loader::Release;
use toml::{Table, Value};

/// The deployment's trusted inputs, built into the image (F06).
pub const PROFILE: &str = include_str!("../../../os/etc/profile.toml");
pub const POLICY: &str = include_str!("../../../os/etc/policy.toml");
pub const CATALOG: &str = include_str!("../../../os/share/contracts/catalog.json");

pub struct Profile {
    pub id: Id,
    pub capacity: Capacity,
    pub ticks_per_second: u64,
    pub transition_ticks: u64,
    pub max_artifact: usize,
}

fn unsupported<T>() -> Outcome<T> {
    reject(Reason::Unsupported)
}

fn amount(table: &Table, section: &str, key: &str) -> Outcome<u64> {
    match table
        .get(section)
        .and_then(|found| found.get(key))
        .and_then(Value::as_integer)
    {
        Some(value) if value > 0 => Ok(value.unsigned_abs()),
        _ => unsupported(),
    }
}

/// F06: every mandatory bound present and positive, or the profile fails closed.
pub fn profile(source: &str) -> Outcome<Profile> {
    let Ok(table) = source.parse::<Table>() else {
        return unsupported();
    };
    let Some(id) = table.get("id").and_then(Value::as_str) else {
        return unsupported();
    };
    for section in [
        "execution",
        "artifact",
        "transport",
        "clock",
        "limits",
        "capacity",
        "security",
        "failure",
    ] {
        if !table.get(section).is_some_and(Value::is_table) {
            return unsupported();
        }
    }
    let limits = Limits {
        memory_bytes: amount(&table, "limits", "memory-bytes")?,
        threads: amount(&table, "limits", "threads")?,
        outstanding_calls: amount(&table, "limits", "outstanding-calls")?,
    };
    let capacity = Capacity {
        limits,
        memory_bytes: amount(&table, "capacity", "memory-bytes")?,
        threads: amount(&table, "capacity", "threads")?,
        outstanding_calls: amount(&table, "capacity", "outstanding-calls")?,
        leases: amount(&table, "capacity", "leases")?,
        control_threads: amount(&table, "capacity", "control-reserve-threads")?,
        queue: amount(&table, "transport", "queue-capacity")?,
        max_payload_bytes: amount(&table, "transport", "max-payload-bytes")?,
        budget: amount(&table, "clock", "interrupt-ticks")?,
    };
    amount(&table, "execution", "lanes")?;
    Ok(Profile {
        id: id.to_owned(),
        capacity,
        ticks_per_second: amount(&table, "clock", "ticks-per-second")?,
        transition_ticks: amount(&table, "clock", "transition-ticks")?,
        max_artifact: usize::try_from(amount(&table, "artifact", "max-artifact-bytes")?)
            .unwrap_or(usize::MAX),
    })
}

/// The deployment policy: what each role may be granted, and which roles may use each facility.
#[derive(Clone, Debug, Default)]
pub struct Policy {
    pub id: Id,
    pub approved: BTreeSet<(Id, Id, Id)>,
    pub facilities: BTreeSet<(Id, Id)>,
}

/// The named string fields of every entry of a list, in the order asked. A missing field makes the policy invalid.
fn entries(table: &Table, list: &str, keys: &[&str]) -> Outcome<Vec<Vec<Id>>> {
    let Some(items) = table.get(list).and_then(Value::as_array) else {
        return reject(Reason::Invalid);
    };
    items
        .iter()
        .map(|item| {
            keys.iter()
                .map(|key| item.get(*key).and_then(Value::as_str).map(str::to_owned))
                .collect::<Option<Vec<Id>>>()
                .map_or_else(|| reject(Reason::Invalid), Ok)
        })
        .collect()
}

pub fn policy(source: &str) -> Outcome<Policy> {
    let Ok(table) = source.parse::<Table>() else {
        return reject(Reason::Invalid);
    };
    let Some(id) = table.get("id").and_then(Value::as_str) else {
        return reject(Reason::Invalid);
    };
    Ok(Policy {
        id: id.to_owned(),
        approved: entries(&table, "approve", &["role", "target", "action"])?
            .into_iter()
            .filter_map(|entry| match entry.as_slice() {
                [role, target, action] => Some((role.clone(), target.clone(), action.clone())),
                _ => None,
            })
            .collect(),
        facilities: entries(&table, "facilities", &["service", "role"])?
            .into_iter()
            .filter_map(|entry| match entry.as_slice() {
                [service, role] => Some((service.clone(), role.clone())),
                _ => None,
            })
            .collect(),
    })
}

/// The contract releases the deployment trusts (C04), from the catalog built out of spec/.
pub fn catalog(source: &str) -> Outcome<Vec<Release>> {
    let Ok(serde_json::Value::Array(items)) = serde_json::from_str::<serde_json::Value>(source)
    else {
        return reject(Reason::Invalid);
    };
    items
        .iter()
        .map(|item| {
            let field = |key: &str| {
                item.get(key)
                    .and_then(serde_json::Value::as_str)
                    .map(str::to_owned)
            };
            match (
                field("service"),
                field("version"),
                field("pin"),
                field("interface"),
            ) {
                (Some(service), Some(version), Some(pin), Some(interface)) => Ok(Release {
                    contract: Contract {
                        service,
                        version,
                        pin,
                    },
                    interface,
                }),
                _ => reject(Reason::Invalid),
            }
        })
        .collect()
}
