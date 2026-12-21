use topsi_core::system::{DirectoryEntry, Kind, is_kernel_path};

pub const LIMIT: usize = 2000;

pub fn hidden(path: &str) -> bool {
    is_kernel_path(&format!("{path}/"))
        || path
            .split('/')
            .any(|part| part.starts_with('.') && part != ".config")
}

fn join(directory: &str, name: &str) -> String {
    if directory == "/" {
        format!("/{name}")
    } else {
        format!("{directory}/{name}")
    }
}

pub struct Walk {
    pub roots: Vec<String>,
    slots: Vec<Option<Vec<DirectoryEntry>>>,
    found: Vec<String>,
}

pub enum Next {
    List(Vec<String>),
    Done(Vec<String>),
}

impl Walk {
    pub fn new(roots: Vec<String>) -> Self {
        Self {
            slots: vec![None; roots.len()],
            roots,
            found: Vec::new(),
        }
    }

    pub fn fill(&mut self, slot: usize, entries: Vec<DirectoryEntry>) -> Option<Next> {
        *self.slots.get_mut(slot)? = Some(entries);
        if self.slots.iter().any(Option::is_none) {
            return None;
        }
        let mut folders = Vec::new();
        for (root, entries) in self.roots.iter().zip(self.slots.drain(..)) {
            for entry in entries.unwrap_or_default() {
                let path = join(root, &entry.name);
                if hidden(&path) {
                    continue;
                }
                match entry.kind {
                    Kind::File => self.found.push(path),
                    Kind::Directory => folders.push(path),
                }
            }
        }
        if folders.is_empty() || self.found.len() >= LIMIT {
            let mut found = std::mem::take(&mut self.found);
            found.truncate(LIMIT);
            return Some(Next::Done(found));
        }
        self.slots = vec![None; folders.len()];
        self.roots = folders.clone();
        Some(Next::List(folders))
    }
}
