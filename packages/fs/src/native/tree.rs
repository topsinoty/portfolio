use crate::model::{Change, FileInfo, IndexedFile, Kind};
use std::collections::{BTreeMap, BTreeSet};
use std::rc::Rc;

pub type Result<T> = std::result::Result<T, &'static str>;

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Node {
    Directory,
    Base { source: Rc<str>, size: usize },
    File(Rc<[u8]>),
}

impl Node {
    pub fn info(&self) -> FileInfo {
        let size = match self {
            Self::Directory => {
                return FileInfo {
                    kind: Kind::Directory,
                    size: 0,
                };
            }
            Self::Base { size, .. } => *size,
            Self::File(bytes) => bytes.len(),
        };
        FileInfo {
            kind: Kind::File,
            size,
        }
    }
}

pub fn parent(path: &str) -> &str {
    match path.rsplit_once('/') {
        Some(("", _)) | None => "/",
        Some((parent, _)) => parent,
    }
}

pub fn within(path: &str, root: &str) -> bool {
    path == root
        || path
            .strip_prefix(root)
            .is_some_and(|tail| tail.starts_with('/'))
}

pub fn normalize(input: &str) -> Result<String> {
    if !input.starts_with('/')
        || input.encode_utf16().count() > 4096
        || input.chars().any(|c| c < ' ' || c == '\\' || c == '\u{7f}')
    {
        return Err("INVALID_PATH");
    }
    let mut parts = Vec::new();
    for part in input.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop().ok_or("INVALID_PATH")?;
            }
            _ => parts.push(part),
        }
    }
    Ok(format!("/{}", parts.join("/")))
}

fn validate(path: &str) -> Result<()> {
    if path == "/" {
        return Err("ROOT_DIRECTORY");
    }
    if !path.starts_with('/')
        || path.encode_utf16().count() > 4096
        || path[1..]
            .split('/')
            .any(|part| matches!(part, "" | "." | ".."))
        || path.contains(['\\', '\u{7f}'])
        || path.chars().any(|c| c < ' ')
    {
        return Err("INVALID_PATH");
    }
    Ok(())
}

#[derive(Clone, Debug)]
pub struct Tree(pub BTreeMap<String, Node>);

impl Tree {
    pub fn new(index: Vec<IndexedFile>, directories: Vec<String>) -> Result<Self> {
        let mut tree = Self(BTreeMap::from([("/".into(), Node::Directory)]));
        for path in directories {
            if path != "/" {
                validate(&path)?;
                tree.mkdir(&path)?;
            }
        }
        for file in index {
            let path = file.path;
            if validate(&path).is_err() || tree.0.contains_key(&path) {
                return Err("INVALID_INDEX");
            }
            tree.mkdir(parent(&path))?;
            let source = Rc::from(path.as_str());
            tree.0.insert(
                path,
                Node::Base {
                    source,
                    size: file.size,
                },
            );
        }
        Ok(tree)
    }

    pub fn mkdir(&mut self, path: &str) -> Result<()> {
        let mut cursor = path;
        let mut absent = Vec::new();
        while !self.0.contains_key(cursor) {
            absent.push(cursor);
            cursor = parent(cursor);
        }
        if self.0.get(cursor) != Some(&Node::Directory) {
            return Err("NOT_DIRECTORY");
        }
        for path in absent {
            self.0.insert(path.into(), Node::Directory);
        }
        Ok(())
    }

    pub fn put(&mut self, path: String, value: Vec<u8>) -> Result<()> {
        if self.0.get(&path) == Some(&Node::Directory) {
            return Err("IS_DIRECTORY");
        }
        self.mkdir(parent(&path))?;
        self.0.insert(path, Node::File(value.into()));
        Ok(())
    }

    pub fn hydrate(&self, changes: Vec<Change>) -> Result<Self> {
        let mut tree = self.clone();
        let mut seen = BTreeSet::new();
        for change in &changes {
            let path = change.path();
            if validate(path).is_err() || !seen.insert(path) {
                return Err("INVALID_OVERLAY");
            }
            tree.0.remove(path);
        }
        for change in changes {
            match change {
                Change::Mkdir { path } => tree.mkdir(&path)?,
                Change::Write { path, value } => tree.put(path, value)?,
                Change::Remove { .. } => {}
            }
        }
        if tree
            .0
            .keys()
            .any(|p| tree.0.get(parent(p)) != Some(&Node::Directory))
        {
            return Err("INVALID_OVERLAY");
        }
        Ok(tree)
    }

    pub fn change(&mut self, change: Change) -> Result<()> {
        validate(change.path())?;
        match change {
            Change::Write { path, value } => self.put(path, value),
            Change::Remove { path } => {
                if !self.0.contains_key(&path) {
                    return Err("NOT_FOUND");
                }
                if self.0.keys().any(|child| parent(child) == path) {
                    return Err("NOT_EMPTY");
                }
                self.0.remove(&path);
                Ok(())
            }
            Change::Mkdir { path } => {
                if self.0.contains_key(&path) {
                    return Err("ALREADY_EXISTS");
                }
                self.mkdir(&path)
            }
        }
    }

    pub fn rename(&mut self, path: &str, to: &str) -> Result<()> {
        validate(path)?;
        if !self.0.contains_key(path) {
            return Err("NOT_FOUND");
        }
        if within(to, path) || self.0.contains_key(to) {
            return Err("INVALID_RENAME");
        }
        validate(to)?;
        self.mkdir(parent(to))?;
        let mut moved = BTreeMap::new();
        self.0.retain(|name, item| {
            if !within(name, path) {
                return true;
            }
            moved.insert(format!("{to}{}", &name[path.len()..]), item.clone());
            false
        });
        for name in moved.keys() {
            validate(name)?;
        }
        self.0.append(&mut moved);
        Ok(())
    }

    pub fn restore(&mut self, original: &Self, path: &str) -> Result<()> {
        validate(path)?;
        self.0.retain(|name, _| !within(name, path));
        for (name, node) in &original.0 {
            if within(name, path) {
                self.mkdir(parent(name))?;
                self.0.insert(name.clone(), node.clone());
            }
        }
        Ok(())
    }
}
