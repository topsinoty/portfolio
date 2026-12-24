use crate::{DENIED, Machine, Result};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::BTreeMap;
use topsi_core::edit::Edit;
use topsi_core::paths::normalize;
use topsi_core::system::{DirectoryEntry, FileInfo, Kind};

#[derive(Debug, Serialize, Deserialize)]
pub struct Target {
    pub prefix: String,
    pub path: String,
    pub generated: bool,
}

fn inner(path: &str, prefix: &str) -> String {
    match path.strip_prefix(prefix) {
        Some("") => "/".into(),
        Some(rest) => rest.into(),
        None => path.into(),
    }
}

fn below(path: &str) -> String {
    if path == "/" {
        "/".into()
    } else {
        format!("{path}/")
    }
}

const GENERATED: [&str; 4] = ["/proc", "/sys", "/dev", "/var/log"];

fn child_mounts(
    path: &str,
    entries: Vec<DirectoryEntry>,
    mounts: &[String],
) -> Vec<DirectoryEntry> {
    let mut names: BTreeMap<String, DirectoryEntry> = entries
        .into_iter()
        .map(|entry| (entry.name.clone(), entry))
        .collect();
    let prefix = below(path);
    for mount in mounts
        .iter()
        .filter(|mount| **mount != path && mount.starts_with(&prefix))
    {
        let name = mount
            .strip_prefix(&prefix)
            .and_then(|tail| tail.split('/').next())
            .unwrap_or_default();
        names.insert(
            name.into(),
            DirectoryEntry {
                name: name.into(),
                kind: Kind::Directory,
                size: 0,
            },
        );
    }
    let mut children: Vec<DirectoryEntry> = names.into_values().collect();
    children.sort_by(|left, right| {
        match topsi_core::paths::compare_names(&left.name, &right.name) {
            order if order < 0 => Ordering::Less,
            order if order > 0 => Ordering::Greater,
            _ => Ordering::Equal,
        }
    });
    children
}

fn within(path: &str, root: &str) -> bool {
    root == "/"
        || path == root
        || path
            .strip_prefix(root)
            .is_some_and(|tail| tail.starts_with('/'))
}

fn generated(path: &str) -> bool {
    GENERATED.iter().any(|root| within(path, root))
}

impl Machine {
    fn allows(&self, pid: u32, path: &str, write: bool) -> bool {
        let Ok(task) = self.processes.live(pid) else {
            return false;
        };
        let grants = &task.grants;
        let roots = if write { &grants.write } else { &grants.read };
        roots.iter().any(|root| match self.layout.place(root) {
            Some(place) => within(path, place),
            None if root == "~" || root.starts_with("~/") => {
                within(path, &format!("{}{}", self.layout.user_home, &root[1..]))
            }
            None => within(path, root),
        })
    }

    fn mounted(&self, path: &str) -> Option<&String> {
        self.mounts
            .iter()
            .filter(|root| within(path, root))
            .max_by_key(|root| root.len())
    }
}

impl Machine {
    pub fn generated(&self) -> Vec<String> {
        GENERATED.map(String::from).into()
    }

    pub fn mount_paths(&self) -> Vec<String> {
        let mut paths = vec![
            "/".to_string(),
            self.layout.user_home.clone(),
            "/src".to_string(),
        ];
        paths.extend(self.generated());
        paths.extend(self.mounts.iter().cloned());
        paths
    }

    pub fn mount(&mut self, path: &str) -> Result<String> {
        self.available()?;
        let path = normalize(path)?;
        if generated(&path)
            || GENERATED.iter().any(|item| within(item, &path))
            || !self.mounts.insert(path.clone())
        {
            return Err("CONFLICT");
        }
        Ok(path)
    }

    pub fn visible(&self, pid: u32, path: &str) -> bool {
        !generated(path) && self.mounted(path).is_none() && self.allows(pid, path, false)
    }

    pub fn stat(&self, path: &str, info: Option<FileInfo>) -> Result<Option<FileInfo>> {
        let prefix = format!("{}/", normalize(path)?);
        if info.is_some() || !self.mount_paths().iter().any(|m| m.starts_with(&prefix)) {
            return Ok(info);
        }
        Ok(Some(FileInfo {
            kind: Kind::Directory,
            size: 0,
        }))
    }

    pub fn list(&self, path: &str, entries: Vec<DirectoryEntry>) -> Result<Vec<DirectoryEntry>> {
        Ok(child_mounts(
            &normalize(path)?,
            entries,
            &self.mount_paths(),
        ))
    }

    pub fn resolve(&self, pid: u32, path: &str, write: bool) -> Result<Target> {
        self.processes.live(pid)?;
        let path = normalize(path)?;
        if !self.allows(pid, &path, write) {
            return Err(DENIED);
        }
        let path = path.as_str();
        if write
            && (generated(path)
                || within(&self.layout.user_home, path)
                || within("/src", path)
                || GENERATED.iter().any(|root| within(root, path))
                || self.mounts.iter().any(|root| within(root, path)))
        {
            return Err("READ_ONLY");
        }
        let prefix = if generated(path) {
            String::new()
        } else {
            self.mounted(path).cloned().unwrap_or_default()
        };
        Ok(Target {
            path: inner(path, &prefix),
            generated: generated(path),
            prefix,
        })
    }

    pub fn resolve_edits(&self, pid: u32, edits: Vec<Edit>) -> Result<(String, Vec<Edit>)> {
        let mut prefix: Option<String> = None;
        for path in edits.iter().flat_map(Edit::paths) {
            let target = self.resolve(pid, path, true)?;
            if *prefix.get_or_insert_with(|| target.prefix.clone()) != target.prefix {
                return Err("CONFLICT");
            }
        }
        let prefix = prefix.unwrap_or_default();
        let edits = edits
            .into_iter()
            .map(|edit| edit.map(|path| Ok(inner(&normalize(path)?, &prefix))))
            .collect::<Result<_>>()?;
        Ok((prefix, edits))
    }
}
