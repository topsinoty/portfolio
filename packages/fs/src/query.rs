use crate::files::Files;
use crate::model::{Change, Edit, Operation};
use crate::tree::{Node, Result, normalize};
use crate::{Answer, Effect, Message};
use topsi_core::system::FsStatus;

impl Files {
    pub(crate) fn answer(&self, message: &Message) -> Result<Answer> {
        let volume = &self.volume;
        Ok(match message {
            Message::Stat { path, .. } => Answer::Info(
                volume
                    .at(volume.revision)?
                    .0
                    .get(&normalize(path)?)
                    .map(Node::info),
            ),
            Message::List { path, .. } => Answer::Entries(volume.list(&normalize(path)?)?),
            Message::Paths { revision, .. } => Answer::Paths(
                volume
                    .at(revision.unwrap_or(volume.revision))?
                    .0
                    .iter()
                    .filter(|(_, node)| **node != Node::Directory)
                    .map(|(path, _)| path.clone())
                    .collect(),
            ),
            Message::Status { .. } => Answer::Status(FsStatus {
                backend: self.backend,
                revision: volume.revision,
                read_only: volume.read_only,
                reason: self.reason.clone(),
                error: self.error.clone(),
                free_bytes: None,
            }),
            Message::Indexed { path, .. } => {
                Answer::Indexed(self.index.iter().any(|item| item.path == *path))
            }
            Message::Changes { .. } => Answer::Changes(volume.changes(false)?),
            _ => return Err("NOT_A_QUERY"),
        })
    }

    pub(crate) fn reset(
        &mut self,
        request: u32,
        expected: Vec<Change>,
        ignored: &str,
    ) -> Result<Vec<Effect>> {
        let current: Vec<Change> = self
            .volume
            .changes(false)?
            .into_iter()
            .filter(|item| !item.path().starts_with(ignored))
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
