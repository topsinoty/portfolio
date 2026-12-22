use crate::{DENIED, Machine, Result};
use std::cmp::Ordering;
use std::collections::BTreeMap;
use topsi_core::system::{DirectoryEntry, Kind};

const GENERATED: [&str; 4] = ["/proc", "/sys", "/dev", "/var/log"];

pub fn child_mounts(
    path: &str,
    entries: Vec<DirectoryEntry>,
    mounts: &[String],
) -> Vec<DirectoryEntry> {
    let mut names: BTreeMap<String, DirectoryEntry> = entries
        .into_iter()
        .map(|entry| (entry.name.clone(), entry))
        .collect();
    let prefix = if path == "/" {
        "/".to_string()
    } else {
        format!("{path}/")
    };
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
        roots.iter().any(|root| {
            if root == "~" || root.starts_with("~/") {
                within(path, &format!("{}{}", self.home, &root[1..]))
            } else {
                within(path, root)
            }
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

    pub fn mount(&mut self, path: String) -> Result<()> {
        self.available()?;
        if generated(&path)
            || GENERATED.iter().any(|item| within(item, &path))
            || !self.mounts.insert(path)
        {
            return Err("CONFLICT");
        }
        Ok(())
    }

    pub fn visible(&self, pid: u32, path: &str) -> bool {
        !generated(path) && self.mounted(path).is_none() && self.allows(pid, path, false)
    }

    pub fn resolve(&self, pid: u32, path: &str, write: bool) -> Result<String> {
        self.processes.live(pid)?;
        if !self.allows(pid, path, write) {
            return Err(DENIED);
        }
        if write
            && (generated(path)
                || within(&self.home, path)
                || within("/usr/src", path)
                || GENERATED.iter().any(|root| within(root, path))
                || self.mounts.iter().any(|root| within(root, path)))
        {
            return Err("READ_ONLY");
        }
        if generated(path) {
            return Ok("kernel".to_string());
        }
        Ok(self.mounted(path).cloned().unwrap_or_default())
    }

    pub fn resolve_edits(&self, pid: u32, paths: &[String]) -> Result<String> {
        let Some(first) = paths.first() else {
            return Ok(String::new());
        };
        let prefix = self.resolve(pid, first, true)?;
        for path in &paths[1..] {
            if self.resolve(pid, path, true)? != prefix {
                return Err("CONFLICT");
            }
        }
        Ok(prefix)
    }
}
