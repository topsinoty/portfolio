use crate::files::model::{Change, Edit, Operation};
use crate::files::store::Files;
use crate::files::tree::{Node, Result, normalize};
use crate::files::{Answer, FilesEffect, FilesMessage};
use topsi_core::system::{Backend, FsStatus};

pub(crate) fn label(backend: Backend, read_only: bool) -> String {
    let name = match backend {
        Backend::Memory => "memory",
        Backend::Http => "http",
        Backend::Opfs => "opfs",
        Backend::Indexeddb => "indexeddb",
    };
    if read_only {
        format!("Storage {name}, read only")
    } else if backend == Backend::Memory {
        "Memory only".into()
    } else {
        format!("Storage {name}")
    }
}

impl Files {
    pub(crate) fn answer(&self, message: &FilesMessage) -> Result<Answer> {
        let volume = &self.volume;
        Ok(match message {
            FilesMessage::Stat { path, .. } => Answer::Info(
                volume
                    .at(volume.revision)?
                    .0
                    .get(&normalize(path)?)
                    .map(Node::info),
            ),
            FilesMessage::List { path, .. } => Answer::Entries(volume.list(&normalize(path)?)?),
            FilesMessage::Paths { revision, .. } => Answer::Paths(
                volume
                    .at(revision.unwrap_or(volume.revision))?
                    .0
                    .iter()
                    .filter(|(_, node)| **node != Node::Directory)
                    .map(|(path, _)| path.clone())
                    .collect(),
            ),
            FilesMessage::Status { .. } => Answer::Status(FsStatus {
                backend: self.backend,
                revision: volume.revision,
                read_only: volume.read_only,
                reason: self.reason.clone(),
                error: self.error.clone(),
                free_bytes: None,
                label: Some(label(self.backend, volume.read_only)),
            }),
            FilesMessage::Indexed { path, .. } => {
                Answer::Indexed(self.index.iter().any(|item| item.path == *path))
            }
            FilesMessage::Changes { .. } => Answer::Changes(volume.changes(false)?),
            _ => return Err("NOT_A_QUERY"),
        })
    }

    pub(crate) fn reset(
        &mut self,
        request: u32,
        expected: Vec<Change>,
        ignored: &str,
    ) -> Result<Vec<FilesEffect>> {
        let current: Vec<Change> = self
            .volume
            .changes(false)?
            .into_iter()
            .filter(|item| !kept(item.path(), ignored))
            .collect();
        let known = |item: &Change| expected.iter().find(|change| change.path() == item.path());
        if current.len() != expected.len() || current.iter().any(|item| known(item) != Some(item)) {
            return Err("WORKSPACE_CHANGED");
        }
        let edits = current
            .into_iter()
            .map(|item| {
                Edit::Move(Operation::Restore {
                    path: item.path().into(),
                })
            })
            .collect();
        self.commit(request, self.volume.revision, edits)
    }
}

fn kept(path: &str, ignored: &str) -> bool {
    path.starts_with(ignored) || ignored.starts_with(&format!("{path}/"))
}

#[cfg(test)]
mod tests {
    use super::{kept, label};

    #[test]
    fn reset_keeps_the_ignored_folder_and_its_parents() {
        let state = "/home/visitor/.local/state/";
        assert!(kept("/home/visitor/.local/state/apps/a.json", state));
        assert!(kept("/home/visitor/.local/state", state));
        assert!(kept("/home/visitor/.local", state));
        assert!(!kept("/home/visitor/notes", state));
        assert!(!kept("/home/visitor/.local/stated", state));
    }
    use topsi_core::system::Backend;

    #[test]
    fn names_the_storage() {
        assert_eq!(label(Backend::Opfs, false), "Storage opfs");
        assert_eq!(label(Backend::Memory, false), "Memory only");
        assert_eq!(
            label(Backend::Indexeddb, true),
            "Storage indexeddb, read only"
        );
    }
}
