use crate::edit::{Change, Edit, Operation};
use crate::wit::types;

impl From<Change> for types::Change {
    fn from(value: Change) -> Self {
        match value {
            Change::Write { path, value } => Self::Write(types::Write { path, value }),
            Change::Mkdir { path } => Self::Mkdir(path),
            Change::Remove { path } => Self::Remove(path),
        }
    }
}

impl From<types::Change> for Change {
    fn from(value: types::Change) -> Self {
        match value {
            types::Change::Write(types::Write { path, value }) => Self::Write { path, value },
            types::Change::Mkdir(path) => Self::Mkdir { path },
            types::Change::Remove(path) => Self::Remove { path },
        }
    }
}

impl From<Edit> for types::Edit {
    fn from(value: Edit) -> Self {
        match value {
            Edit::Modify(change) => Self::Modify(change.into()),
            Edit::Move(Operation::Rename { path, to }) => {
                Self::Move(types::Operation::Rename(types::Rename { path, to }))
            }
            Edit::Move(Operation::Restore { path }) => Self::Move(types::Operation::Restore(path)),
        }
    }
}

impl From<types::Edit> for Edit {
    fn from(value: types::Edit) -> Self {
        match value {
            types::Edit::Modify(change) => Self::Modify(change.into()),
            types::Edit::Move(types::Operation::Rename(types::Rename { path, to })) => {
                Self::Move(Operation::Rename { path, to })
            }
            types::Edit::Move(types::Operation::Restore(path)) => {
                Self::Move(Operation::Restore { path })
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::edit::{Change, Edit, Operation};
    use crate::wit::types;

    #[test]
    fn edits_survive_the_interface() {
        let edits = [
            Edit::Modify(Change::Write {
                path: "/a".into(),
                value: vec![1],
            }),
            Edit::Modify(Change::Mkdir { path: "/b".into() }),
            Edit::Modify(Change::Remove { path: "/c".into() }),
            Edit::Move(Operation::Rename {
                path: "/d".into(),
                to: "/e".into(),
            }),
            Edit::Move(Operation::Restore { path: "/f".into() }),
        ];
        for edit in edits {
            let before = format!("{edit:?}");
            assert_eq!(format!("{:?}", Edit::from(types::Edit::from(edit))), before);
        }
    }
}
