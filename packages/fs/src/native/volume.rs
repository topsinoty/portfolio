use crate::model::{Change, Copy, DirectoryEntry, Edit, FileInfo, Operation};
use crate::tree::{Node, Result, Tree, parent};
use std::collections::BTreeMap;

pub struct Volume {
    original: Tree,
    history: BTreeMap<u32, Tree>,
    pending: Option<Tree>,
    pub revision: u32,
    pub read_only: bool,
}

impl Volume {
    pub fn new(
        original: Tree,
        changes: Vec<Change>,
        revision: u32,
        read_only: bool,
    ) -> Result<Self> {
        let current = original.hydrate(changes)?;
        Ok(Self {
            original,
            history: BTreeMap::from([(revision, current)]),
            pending: None,
            revision,
            read_only,
        })
    }

    pub fn at(&self, revision: u32) -> Result<&Tree> {
        self.history.get(&revision).ok_or("REVISION_NOT_FOUND")
    }

    pub fn list(&self, path: &str) -> Result<Vec<DirectoryEntry>> {
        let tree = &self.at(self.revision)?.0;
        match tree.get(path) {
            None => return Err("NOT_FOUND"),
            Some(Node::Directory) => {}
            _ => return Err("NOT_DIRECTORY"),
        }
        let key = |name: &str| name.trim_start_matches('.').to_lowercase();
        let mut entries: Vec<_> = tree
            .iter()
            .filter(|(p, _)| p.as_str() != "/" && parent(p) == path)
            .map(|(p, item)| {
                let FileInfo { kind, size } = item.info();
                DirectoryEntry {
                    name: p.rsplit('/').next().unwrap_or_default().into(),
                    kind,
                    size,
                }
            })
            .collect();
        entries.sort_by(|a, b| key(&a.name).cmp(&key(&b.name)).then(a.name.cmp(&b.name)));
        Ok(entries)
    }

    pub fn stage(&mut self, expected: u32, edits: Vec<Edit>) -> Result<Vec<Copy>> {
        if self.read_only {
            return Err("READ_ONLY");
        }
        if self.pending.is_some() {
            return Err("REVISION_LOCKED");
        }
        if expected != self.revision {
            return Err("REVISION_CONFLICT");
        }
        if edits.is_empty() {
            return Ok(vec![]);
        }
        self.revision.checked_add(1).ok_or("REVISION_LIMIT")?;
        let mut next = self.at(expected)?.clone();
        for edit in edits {
            match edit.normalized()? {
                Edit::Modify(change) => next.change(change)?,
                Edit::Move(Operation::Rename { path, to }) => next.rename(&path, &to)?,
                Edit::Move(Operation::Restore { path }) => next.restore(&self.original, &path)?,
            }
        }
        let copies = next
            .0
            .iter()
            .filter_map(|(path, node)| match node {
                Node::Base { source, .. } if source.as_ref() != path => Some(Copy {
                    path: path.clone(),
                    source: source.to_string(),
                }),
                _ => None,
            })
            .collect();
        self.pending = Some(next);
        Ok(copies)
    }

    pub fn fill(&mut self, path: &str, bytes: Vec<u8>) -> Result<()> {
        let pending = self.pending.as_mut().ok_or("NO_TRANSACTION")?;
        match pending.0.get_mut(path) {
            Some(Node::Base { source, size }) if source.as_ref() != path => {
                if bytes.len() != *size {
                    return Err("SIZE_MISMATCH");
                }
                pending.put(path.into(), bytes)
            }
            _ => Err("INVALID_PATH"),
        }
    }

    pub fn changes(&self, staged: bool) -> Result<Vec<Change>> {
        let tree = if staged {
            self.pending.as_ref().ok_or("NO_TRANSACTION")?
        } else {
            self.at(self.revision)?
        };
        let mut result = Vec::new();
        for path in self.original.0.keys() {
            if !tree.0.contains_key(path) {
                result.push(Change::Remove { path: path.clone() });
            }
        }
        for (path, node) in &tree.0 {
            if self.original.0.get(path) == Some(node) {
                continue;
            }
            let path = path.clone();
            result.push(match node {
                Node::Directory => Change::Mkdir { path },
                Node::File(bytes) => Change::Write {
                    path,
                    value: bytes.to_vec(),
                },
                Node::Base { .. } => return Err("INCOMPLETE_COPY"),
            });
        }
        result.sort_unstable_by(|a, b| a.path().cmp(b.path()));
        Ok(result)
    }

    pub fn finish(&mut self, saved: bool) -> Result<u32> {
        let pending = self.pending.take().ok_or("NO_TRANSACTION")?;
        if saved {
            if pending.0.iter().any(
                |(path, node)| matches!(node, Node::Base { source, .. } if source.as_ref() != path),
            ) {
                return Err("INCOMPLETE_COPY");
            }
            self.revision += 1;
            self.history.insert(self.revision, pending);
        }
        Ok(self.revision)
    }
}
