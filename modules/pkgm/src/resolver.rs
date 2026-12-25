use crate::metadata::{CatalogEntry, Lock, LockKind, Packages};
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    kind: LockKind,
    packages: Packages,
    catalog: Vec<CatalogEntry>,
}

pub fn resolve(text: &str) -> Result<String, String> {
    let Request {
        kind,
        packages,
        catalog,
    } = serde_json::from_str(text).map_err(|_| "INVALID_REQUEST")?;
    let lock = resolve_lock(kind, &packages, catalog)?;
    serde_json::to_string(&lock).map_err(|_| "INVALID_LOCK".into())
}

pub fn resolve_lock(
    kind: LockKind,
    packages: &Packages,
    catalog: Vec<CatalogEntry>,
) -> Result<Lock, String> {
    if !packages.valid() {
        return Err("INVALID_PACKAGES".into());
    }
    let mut available = BTreeMap::new();
    for entry in catalog {
        if !entry.valid() {
            return Err("INVALID_CATALOG".into());
        }
        if available.insert(entry.descriptor.key(), entry).is_some() {
            return Err("DUPLICATE_CATALOG_ENTRY".into());
        }
    }
    let keys = match kind {
        LockKind::Boot => &packages.boot,
        LockKind::Build => &packages.build,
    };
    let mut resolved = Vec::new();
    for wanted in keys {
        let found = available
            .get(wanted)
            .or_else(|| {
                let mut sourced = available.values().filter(|entry| {
                    packages.sources.contains_key(wanted) && &entry.descriptor.id == wanted
                });
                sourced.next().filter(|_| sourced.next().is_none())
            })
            .ok_or_else(|| format!("MISSING_PACKAGE: {wanted}"))?;
        resolved.push(found.clone());
    }
    let sorted = order(&resolved)?;
    Ok(Lock {
        version: 1,
        kind,
        packages: sorted.into_iter().cloned().collect(),
    })
}

impl Lock {
    pub fn parse(text: &str) -> Result<Self, String> {
        let lock: Self = serde_json::from_str(text).map_err(|_| "INVALID_LOCK")?;
        if lock.version != 1 || !lock.packages.iter().all(CatalogEntry::valid) {
            return Err("INVALID_LOCK".into());
        }
        let sorted = order(&lock.packages)?;
        if !sorted
            .iter()
            .map(|item| &item.descriptor.id)
            .eq(lock.packages.iter().map(|item| &item.descriptor.id))
        {
            return Err("INVALID_ORDER".into());
        }
        Ok(lock)
    }

    pub fn verify(expected: &str, bytes: &[u8]) -> Result<Self, String> {
        let lock = Self::parse(expected)?;
        let canonical = serde_json::to_value(&lock).map_err(|_| "INVALID_LOCK")?;
        if serde_json::from_slice::<serde_json::Value>(bytes)
            .ok()
            .as_ref()
            != Some(&canonical)
        {
            let kind = canonical
                .get("kind")
                .and_then(serde_json::Value::as_str)
                .ok_or("INVALID_LOCK")?;
            return Err(format!("STALE_LOCK: {kind}"));
        }
        Ok(lock)
    }
}

fn order(packages: &[CatalogEntry]) -> Result<Vec<&CatalogEntry>, String> {
    let mut entries = BTreeMap::new();
    let mut services: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    let mut commands = BTreeSet::new();
    for entry in packages {
        let item = &entry.descriptor;
        if entries.insert(item.id.as_str(), entry).is_some() {
            return Err("DUPLICATE_ID".into());
        }
        for command in &item.commands {
            if !commands.insert(command) {
                return Err("DUPLICATE_COMMAND".into());
            }
        }
        for service in &item.provides {
            let providers = services.entry(service).or_default();
            if !providers.is_empty() && !["program@1", "command@1"].contains(&service.as_str()) {
                return Err(format!("MULTIPLE_PROVIDERS: {service}"));
            }
            providers.push(&item.id);
        }
    }
    for providers in services.values_mut() {
        providers.sort_unstable();
    }
    let mut done = BTreeSet::new();
    let mut active = BTreeSet::new();
    let mut result = Vec::new();
    for id in entries.keys() {
        visit(id, &entries, &services, &mut active, &mut done, &mut result)?;
    }
    Ok(result)
}

fn visit<'a>(
    id: &'a str,
    entries: &BTreeMap<&str, &'a CatalogEntry>,
    services: &BTreeMap<&str, Vec<&'a str>>,
    active: &mut BTreeSet<&'a str>,
    done: &mut BTreeSet<&'a str>,
    result: &mut Vec<&'a CatalogEntry>,
) -> Result<(), String> {
    if done.contains(id) {
        return Ok(());
    }
    if !active.insert(id) {
        return Err(format!("CYCLE: {id}"));
    }
    let item = entries
        .get(id)
        .ok_or_else(|| format!("MISSING_PACKAGE: {id}"))?;
    for service in &item.descriptor.requires {
        let providers = services
            .get(service.as_str())
            .ok_or_else(|| format!("{id}: MISSING_SERVICE: {service}"))?;
        for provider in providers {
            visit(provider, entries, services, active, done, result)?;
        }
    }
    active.remove(id);
    done.insert(id);
    result.push(item);
    Ok(())
}
