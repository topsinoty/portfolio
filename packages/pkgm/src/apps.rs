use crate::install::{archive_path, plan, record_path};
use crate::metadata::{AppSelection, CatalogEntry, Lock};
use crate::source::Source;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use tsify::Tsify;

#[derive(Clone, Debug, Default, Serialize, Deserialize, Tsify)]
pub struct Changes {
    pub write: Vec<(String, String)>,
    pub remove: Vec<String>,
    pub archives: Vec<String>,
}

fn installed(lock: &Lock, id: &str) -> bool {
    lock.apps.iter().any(|app| {
        app.package
            .split_once('@')
            .is_some_and(|(name, _)| name == id)
    })
}

pub fn install(
    text: &str,
    entry: CatalogEntry,
    source: Source,
    reserved: &[String],
    swappable: &[String],
) -> Result<Changes, String> {
    if !entry.descriptor.app() {
        return crate::provide::provide(text, entry, swappable);
    }
    let previous = Lock::parse(text)?;
    let descriptor = &entry.descriptor;
    let id = descriptor.id.clone();
    if !installed(&previous, &id)
        && previous
            .packages
            .iter()
            .any(|item| item.descriptor.id == id)
    {
        return Err(format!("SYSTEM_PACKAGE: {id}"));
    }
    let command = descriptor
        .commands
        .first()
        .filter(|_| descriptor.app())
        .ok_or_else(|| format!("NOT_AN_APP: {id}"))?
        .clone();
    if reserved.contains(&command) {
        return Err(format!("COMMAND_TAKEN: {command}"));
    }
    let mut next = without(previous.clone(), &id);
    next.apps.push(AppSelection {
        package: descriptor.key(),
        route: format!("/apps/{id}/"),
        profiles: Vec::new(),
        hidden: false,
        name: id.clone(),
        description: format!("{id} {}", descriptor.version),
        storage: "workspace".into(),
        limits: "default".into(),
        source: Some(source),
        command,
    });
    next.packages.push(entry);
    let order: Vec<CatalogEntry> = crate::resolver::order(&next.packages, &next.apps)?
        .into_iter()
        .cloned()
        .collect();
    next.packages = order;
    changes(&previous, next)
}

pub fn uninstall(text: &str, id: &str) -> Result<Changes, String> {
    let previous = Lock::parse(text)?;
    if !installed(&previous, id) {
        return crate::provide::restore(text, id);
    }
    let next = without(previous.clone(), id);
    changes(&previous, next)
}

fn without(mut lock: Lock, id: &str) -> Lock {
    if installed(&lock, id) {
        lock.apps
            .retain(|app| !app.package.starts_with(&format!("{id}@")));
        lock.packages.retain(|item| item.descriptor.id != id);
    }
    lock
}

pub(crate) fn changes(previous: &Lock, next: Lock) -> Result<Changes, String> {
    let text = serde_json::to_value(&next)
        .map_err(|_| "INVALID_LOCK")?
        .to_string();
    let next = Lock::parse(&text)?;
    let mut write: Vec<(String, String)> =
        serde_json::from_str(&plan(&text)?).map_err(|_| "INVALID_PLAN")?;
    write.insert(0, ("/etc/packages.lock".into(), text));
    let records: BTreeSet<String> = next
        .apps
        .iter()
        .filter_map(|app| record_of(&next, app))
        .collect();
    let hashes = |lock: &Lock| -> BTreeSet<String> {
        lock.packages
            .iter()
            .filter(|item| owned(lock, item))
            .map(|item| item.archive.sha256.clone())
            .collect()
    };
    let (before, after) = (hashes(previous), hashes(&next));
    let remove = previous
        .apps
        .iter()
        .filter_map(|app| record_of(previous, app))
        .filter(|path| !records.contains(path))
        .chain(before.difference(&after).map(|sha| archive_path(sha)))
        .collect();
    let archives = after
        .difference(&before)
        .map(|sha| archive_path(sha))
        .collect();
    Ok(Changes {
        write,
        remove,
        archives,
    })
}

fn owned(lock: &Lock, item: &CatalogEntry) -> bool {
    let key = item.descriptor.key();
    lock.apps.iter().any(|app| app.package == key) || crate::provide::swapped(lock, item)
}

fn record_of(lock: &Lock, app: &AppSelection) -> Option<String> {
    lock.packages
        .iter()
        .find(|item| item.descriptor.key() == app.package)
        .map(|item| record_path(&item.descriptor.id))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> String {
        std::fs::read_to_string("../../os/etc/packages.lock").unwrap_or_default()
    }

    fn app(version: &str, command: &str) -> CatalogEntry {
        let text = serde_json::json!({
            "id": "echoes", "version": version, "license": "MIT", "format": "js-module",
            "entry": "index.js", "memory": "4MB", "stub": false, "provides": ["app@1"],
            "requires": [], "uses": [], "commands": [command],
            "url": "http://127.0.0.1/echoes.zip", "size": 10, "sha256": "a".repeat(63) + version.get(4..5).unwrap_or("0")
        });
        serde_json::from_value(text).unwrap_or_else(|error| panic!("{error}"))
    }

    fn source() -> Source {
        Source::Url("http://127.0.0.1".into())
    }

    #[test]
    fn installs_updates_and_removes() -> Result<(), String> {
        let first = install(&base(), app("0.1.0", "echoes"), source(), &[], &[])?;
        let lock = &first.write[0].1;
        assert!(first.write.iter().any(|(path, text)| {
            path == "/usr/share/applications/echoes.json" && text.contains(r#""graphical":false"#)
        }));
        assert_eq!(first.archives.len(), 1);
        assert!(first.remove.is_empty());
        let second = install(lock, app("0.1.1", "echoes"), source(), &[], &[])?;
        assert!(
            second
                .write
                .iter()
                .any(|(path, _)| path == "/usr/share/applications/echoes.json")
        );
        assert!(
            !second
                .remove
                .iter()
                .any(|path| path.ends_with("echoes.json"))
        );
        assert_eq!(second.remove.len(), 1);
        let gone = uninstall(&second.write[0].1, "echoes")?;
        assert_eq!(gone.remove.len(), 2);
        assert_eq!(gone.write[0].1, base().trim_end());
        Ok(())
    }

    #[test]
    fn refuses() {
        assert!(install(&base(), app("0.1.0", "ls"), source(), &["ls".into()], &[]).is_err());
        assert!(uninstall(&base(), "echoes").is_err());
        assert!(uninstall(&base(), "kernel").is_err());
    }
}
