use std::collections::BTreeMap;

use os_contracts::os::types::types::{Error, FileEntry, Reason};
use os_contracts::rejected;

/// One named node. Directories hold nothing themselves; children are the paths beneath them.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Node {
    Directory,
    File(Vec<u8>),
}

/// The whole file tree, keyed by canonical absolute path, so a snapshot is a clone.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tree {
    pub nodes: BTreeMap<String, Node>,
}

/// The directories every tree starts with.
pub const LAYOUT: [&str; 2] = ["/", "/home"];

impl Default for Tree {
    fn default() -> Self {
        Self {
            nodes: LAYOUT
                .iter()
                .map(|path| ((*path).to_owned(), Node::Directory))
                .collect(),
        }
    }
}

fn fail<T>(reason: Reason) -> Result<T, Error> {
    Err(rejected(reason))
}

/// S07: resolve against a base, drop `.` and empty parts, and refuse to climb above the root.
pub fn resolve(base: &str, path: &str) -> Result<String, Error> {
    let joined = if path.starts_with('/') {
        path.to_owned()
    } else {
        format!("{base}/{path}")
    };
    let mut parts: Vec<&str> = Vec::new();
    for part in joined.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                if parts.pop().is_none() {
                    return fail(Reason::Denied);
                }
            }
            name => parts.push(name),
        }
    }
    Ok(format!("/{}", parts.join("/")))
}

fn parent(path: &str) -> &str {
    match path.rfind('/') {
        Some(0) | None => "/",
        Some(index) => path.get(..index).unwrap_or("/"),
    }
}

impl Tree {
    pub fn read(&self, path: &str) -> Result<Vec<u8>, Error> {
        match self.nodes.get(path) {
            Some(Node::File(data)) => Ok(data.clone()),
            Some(Node::Directory) => fail(Reason::Invalid),
            None => fail(Reason::Missing),
        }
    }

    /// S06: create or replace a file whose parent is an existing directory.
    pub fn write(&mut self, path: &str, data: Vec<u8>) -> Result<(), Error> {
        if path == "/" || matches!(self.nodes.get(path), Some(Node::Directory)) {
            return fail(Reason::Conflict);
        }
        match self.nodes.get(parent(path)) {
            Some(Node::Directory) => {
                self.nodes.insert(path.to_owned(), Node::File(data));
                Ok(())
            }
            Some(Node::File(_)) => fail(Reason::Invalid),
            None => fail(Reason::Missing),
        }
    }

    pub fn stat(&self, path: &str) -> Result<(bool, u64), Error> {
        match self.nodes.get(path) {
            Some(Node::Directory) => Ok((true, 0)),
            Some(Node::File(data)) => Ok((false, data.len() as u64)),
            None => fail(Reason::Missing),
        }
    }

    /// S06: direct children, in UTF-8 byte order.
    pub fn list(&self, path: &str) -> Result<Vec<FileEntry>, Error> {
        if !matches!(self.nodes.get(path), Some(Node::Directory)) {
            return fail(if self.nodes.contains_key(path) {
                Reason::Invalid
            } else {
                Reason::Missing
            });
        }
        let children = self
            .nodes
            .iter()
            .filter(|(child, _)| child.as_str() != path && parent(child) == path);
        Ok(children
            .map(|(child, node)| FileEntry {
                name: child.rsplit('/').next().unwrap_or_default().to_owned(),
                directory: *node == Node::Directory,
            })
            .collect())
    }

    pub fn directory(&self, path: &str) -> Result<(), Error> {
        match self.nodes.get(path) {
            Some(Node::Directory) => Ok(()),
            Some(Node::File(_)) => fail(Reason::Invalid),
            None => fail(Reason::Missing),
        }
    }
}
