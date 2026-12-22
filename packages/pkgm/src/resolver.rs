use crate::metadata::{AppSelection, CatalogEntry, Distro, Lock, LockKind, valid_apps};
use crate::validator::hex;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    kind: LockKind,
    selection: Distro,
    catalog: Vec<CatalogEntry>,
}

pub fn resolve(text: &str) -> Result<String, String> {
    let Request {
        kind,
        selection,
        catalog,
    } = serde_json::from_str(text).map_err(|_| "INVALID_REQUEST")?;
    if !selection.valid() {
        return Err("INVALID_SELECTION".into());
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
    let value = serde_json::to_value(&selection).map_err(|_| "INVALID_SELECTION")?;
    let hash = format!("{:x}", Sha256::digest(value.to_string().as_bytes()));
    let (keys, apps) = match kind {
        LockKind::Browser => (selection.core, selection.apps),
        LockKind::Build => (selection.build, vec![]),
    };
    let mut packages = Vec::new();
    for wanted in keys.iter().chain(apps.iter().map(|app| &app.package)) {
        let found = available
            .get(wanted)
            .or_else(|| {
                let mut sourced = available.values().filter(|entry| {
                    selection.sources.contains_key(wanted) && &entry.descriptor.id == wanted
                });
                sourced.next().filter(|_| sourced.next().is_none())
            })
            .ok_or_else(|| format!("MISSING_PACKAGE: {wanted}"))?;
        packages.push(found.clone());
    }
    let sorted = order(&packages, &apps)?;
    let lock = Lock {
        version: 1,
        kind,
        selection: hash,
        packages: sorted.into_iter().cloned().collect(),
        apps,
        replaced: Vec::new(),
    };
    serde_json::to_string(&lock).map_err(|_| "INVALID_LOCK".into())
}

impl Lock {
    pub fn parse(text: &str) -> Result<Self, String> {
        let lock: Self = serde_json::from_str(text).map_err(|_| "INVALID_LOCK")?;
        if lock.version != 1
            || !hex(&lock.selection, 64)
            || (lock.kind == LockKind::Build && !lock.apps.is_empty())
            || !valid_apps(&lock.apps)
            || !lock
                .packages
                .iter()
                .chain(&lock.replaced)
                .all(CatalogEntry::valid)
        {
            return Err("INVALID_LOCK".into());
        }
        let sorted = order(&lock.packages, &lock.apps)?;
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
        if bytes != canonical.to_string().as_bytes() {
            let kind = canonical["kind"].as_str().ok_or("INVALID_LOCK")?;
            return Err(format!("STALE_LOCK: {kind}"));
        }
        Ok(lock)
    }
}

pub(crate) fn order<'a>(
    packages: &'a [CatalogEntry],
    apps: &[AppSelection],
) -> Result<Vec<&'a CatalogEntry>, String> {
    let mut entries = BTreeMap::new();
    let mut services: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    let mut commands = BTreeSet::new();
    let mut choices: BTreeMap<_, _> = apps
        .iter()
        .map(|app| (&app.package, &app.command))
        .collect();
    for entry in packages {
        let item = &entry.descriptor;
        if entries.insert(item.id.as_str(), entry).is_some() {
            return Err("DUPLICATE_ID".into());
        }
        let choice = choices.remove(&item.key());
        if item.app() != choice.is_some()
            || choice.is_some_and(|command| !item.commands.contains(command))
        {
            return Err(format!("INVALID_SELECTION: {}", item.key()));
        }
        for command in &item.commands {
            if !commands.insert(command) {
                return Err("DUPLICATE_COMMAND".into());
            }
        }
        for service in &item.provides {
            let providers = services.entry(service).or_default();
            if !providers.is_empty()
                && !["program@1", "command@1", "app@1"].contains(&service.as_str())
            {
                return Err(format!("MULTIPLE_PROVIDERS: {service}"));
            }
            providers.push(&item.id);
        }
    }
    if !choices.is_empty() {
        return Err("UNRESOLVED_APP".into());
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
