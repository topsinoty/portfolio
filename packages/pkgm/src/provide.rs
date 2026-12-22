use crate::apps::{Changes, changes};
use crate::install::archive_path;
use crate::metadata::{CatalogEntry, Lock};
use crate::resolver::order;
use serde::{Deserialize, Serialize};
use tsify::Tsify;

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct Provider {
    pub entry: CatalogEntry,
    pub archive: String,
}

fn shares(a: &CatalogEntry, b: &CatalogEntry) -> bool {
    a.descriptor
        .provides
        .iter()
        .any(|name| b.descriptor.provides.contains(name))
}

pub(crate) fn swapped(lock: &Lock, item: &CatalogEntry) -> bool {
    lock.replaced.iter().any(|original| shares(original, item))
}

fn ordered(mut lock: Lock) -> Result<Lock, String> {
    lock.packages = order(&lock.packages, &lock.apps)?
        .into_iter()
        .cloned()
        .collect();
    Ok(lock)
}

pub fn provide(text: &str, entry: CatalogEntry, swappable: &[String]) -> Result<Changes, String> {
    let previous = Lock::parse(text)?;
    if let Some(name) = entry
        .descriptor
        .provides
        .iter()
        .find(|name| !swappable.contains(name))
    {
        return Err(format!("SYSTEM_INTERFACE: {name}"));
    }
    let mut next = previous.clone();
    let (current, kept): (Vec<_>, Vec<_>) = next
        .packages
        .into_iter()
        .partition(|item| shares(item, &entry));
    next.packages = kept;
    for item in current {
        if !swapped(&next, &item) {
            next.replaced.push(item);
        }
    }
    next.replaced
        .retain(|original| original.archive.sha256 != entry.archive.sha256);
    next.packages.push(entry);
    changes(&previous, ordered(next)?)
}

pub fn restore(text: &str, id: &str) -> Result<Changes, String> {
    let previous = Lock::parse(text)?;
    let mut next = previous.clone();
    let index = next
        .packages
        .iter()
        .position(|item| item.descriptor.id == id && swapped(&previous, item))
        .ok_or_else(|| format!("NOT_INSTALLED: {id}"))?;
    let item = next.packages.remove(index);
    let (originals, rest): (Vec<_>, Vec<_>) = next
        .replaced
        .into_iter()
        .partition(|original| shares(original, &item));
    next.replaced = rest;
    next.packages.extend(originals);
    changes(&previous, ordered(next)?)
}

pub fn provider(text: &str, interface: &str) -> Result<Option<Provider>, String> {
    let lock = Lock::parse(text)?;
    Ok(lock
        .packages
        .into_iter()
        .find(|item| {
            item.descriptor
                .provides
                .iter()
                .any(|name| name == interface)
        })
        .map(|entry| Provider {
            archive: archive_path(&entry.archive.sha256),
            entry,
        }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> String {
        std::fs::read_to_string("../../os/etc/packages.lock").unwrap_or_default()
    }

    fn picker(version: &str, sha: char) -> CatalogEntry {
        let text = serde_json::json!({
            "id": "picker", "version": version, "license": "MIT", "format": "js-module",
            "entry": "index.js", "memory": "4MB", "stub": false, "provides": ["picker@1"],
            "requires": [], "uses": [], "commands": [],
            "url": "http://127.0.0.1/picker.zip", "size": 10, "sha256": sha.to_string().repeat(64)
        });
        serde_json::from_value(text).unwrap_or_else(|error| panic!("{error}"))
    }

    fn lock(changes: &Changes) -> &str {
        changes.write.first().map_or("", |(_, text)| text.as_str())
    }

    #[test]
    fn swaps_and_restores_a_provider() -> Result<(), String> {
        let swappable = ["picker@1".to_string()];
        let original = provider(&base(), "picker@1")?.ok_or("no picker")?;
        let swap = provide(&base(), picker("0.5.2", 'b'), &swappable)?;
        assert_eq!(swap.archives, vec![archive_path(&"b".repeat(64))]);
        assert!(swap.remove.is_empty());
        let chosen = provider(lock(&swap), "picker@1")?.ok_or("no picker")?;
        assert_eq!(chosen.entry.descriptor.version, "0.5.2");
        let again = provide(lock(&swap), picker("0.5.3", 'c'), &swappable)?;
        assert_eq!(again.remove, vec![archive_path(&"b".repeat(64))]);
        let back = restore(lock(&again), "picker")?;
        assert_eq!(back.remove, vec![archive_path(&"c".repeat(64))]);
        assert!(back.archives.is_empty());
        assert_eq!(lock(&back), base().trim_end());
        let reinstalled = provide(lock(&swap), original.entry, &swappable)?;
        assert_eq!(lock(&reinstalled), base().trim_end());
        Ok(())
    }

    #[test]
    fn refuses_system_interfaces() {
        let mut kernel = picker("9.0.0", 'd');
        kernel.descriptor.provides = vec!["kernel@1".into()];
        assert!(provide(&base(), kernel, &["picker@1".into()]).is_err());
        assert!(restore(&base(), "picker").is_err());
        assert!(restore(&base(), "kernel").is_err());
    }
}
