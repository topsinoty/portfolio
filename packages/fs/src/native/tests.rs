use crate::model::{Change, Edit, IndexedFile, Operation};
use crate::tree::Tree;
use crate::volume::Volume;

#[test]
fn moved_base_files_cannot_be_committed_with_partial_bytes() {
    let source = IndexedFile {
        path: "/dir/file".into(),
        size: 2,
    };
    let tree = Tree::new(vec![source], vec![]).unwrap();
    let mut fs = Volume::new(tree, vec![], 3, false).unwrap();
    let rename = || {
        Edit::Move(Operation::Rename {
            path: "/dir".into(),
            to: "/other".into(),
        })
    };
    fs.stage(3, vec![rename()]).unwrap();
    assert_eq!(fs.fill("/other/file", vec![1]), Err("SIZE_MISMATCH"));
    assert_eq!(fs.finish(true), Err("INCOMPLETE_COPY"));
    assert_eq!(fs.revision, 3);
    assert!(fs.changes(false).unwrap().is_empty());
    let copies = fs.stage(3, vec![rename()]).unwrap();
    assert_eq!(copies[0].source, "/dir/file");
    fs.fill(&copies[0].path, vec![1, 2]).unwrap();
    assert_eq!(fs.finish(true), Ok(4));
    assert_eq!(
        fs.changes(false).unwrap().last(),
        Some(&Change::Write {
            path: "/other/file".into(),
            value: vec![1, 2],
        })
    );
}

#[test]
fn a_malformed_overlay_cannot_orphan_a_readable_file() {
    let source = IndexedFile {
        path: "/a/child".into(),
        size: 0,
    };
    let tree = Tree::new(vec![source], vec![]).unwrap();
    let overlay = vec![Change::Remove { path: "/a".into() }];
    assert_eq!(tree.hydrate(overlay).unwrap_err(), "INVALID_OVERLAY");
}

mod package {
    use crate::{Answer, Change, Edit, Effect, Files, IndexedFile, Message, Operation, State};
    use serde_bytes::ByteBuf;
    use std::collections::BTreeMap;
    use topsi_core::Package;

    struct Disk {
        fs: Files,
        base: BTreeMap<String, Vec<u8>>,
        saved: Vec<Change>,
        full: bool,
        request: u32,
    }

    fn disk(files: &[(&str, &str)], directories: &[&str]) -> Disk {
        let base: BTreeMap<_, _> = files
            .iter()
            .map(|(path, text)| (path.to_string(), text.as_bytes().to_vec()))
            .collect();
        let index = base
            .iter()
            .map(|(path, bytes)| IndexedFile {
                path: path.clone(),
                size: bytes.len(),
            })
            .collect();
        let state = State {
            index,
            directories: directories.iter().map(|d| d.to_string()).collect(),
            changes: vec![],
            revision: 0,
            read_only: false,
            error: None,
        };
        Disk {
            fs: Files::new(state).unwrap(),
            base,
            saved: vec![],
            full: false,
            request: 0,
        }
    }

    impl Disk {
        fn ask(&mut self, build: impl FnOnce(u32) -> Message) -> Result<Answer, String> {
            self.request += 1;
            let mut queue = self.fs.step(build(self.request)).unwrap();
            let mut answer = None;
            while let Some(effect) = queue.pop() {
                let next = match effect {
                    Effect::Reply { answer: value, .. } => {
                        answer = Some(Ok(value));
                        continue;
                    }
                    Effect::Rejected { error, .. } => {
                        answer = Some(Err(error));
                        continue;
                    }
                    Effect::Fetch { path } => match self.base.get(&path) {
                        Some(bytes) => Message::Filled {
                            path,
                            bytes: ByteBuf::from(bytes.clone()),
                        },
                        None => Message::Unavailable {
                            path,
                            error: "GONE".into(),
                        },
                    },
                    Effect::Persist {
                        request, changes, ..
                    } if !self.full => {
                        self.saved = changes;
                        Message::Persisted { request }
                    }
                    Effect::Persist { request, .. } => Message::Unsaved {
                        request,
                        error: "QUOTA".into(),
                    },
                };
                queue.extend(self.fs.step(next).unwrap());
            }
            answer.unwrap()
        }

        fn text(&mut self, path: &str) -> Result<String, String> {
            match self.ask(|request| Message::Read {
                request,
                path: path.into(),
                revision: None,
            })? {
                Answer::Bytes(bytes) => Ok(String::from_utf8(bytes.into_vec()).unwrap()),
                _ => Err("ANSWER".into()),
            }
        }

        fn edit(&mut self, edit: Edit) -> Result<Answer, String> {
            let expected = match self.ask(|request| Message::Status { request }) {
                Ok(Answer::Status(status)) => status.revision,
                _ => panic!("status"),
            };
            self.ask(|request| Message::Commit {
                request,
                expected,
                edits: vec![edit],
            })
        }

        fn exists(&mut self, path: &str) -> bool {
            let info = self.ask(|request| Message::Stat {
                request,
                path: path.into(),
            });
            matches!(info, Ok(Answer::Info(Some(_))))
        }
    }

    fn write(path: &str, text: &str) -> Edit {
        Edit::Modify(Change::Write {
            path: path.into(),
            value: text.as_bytes().to_vec(),
        })
    }

    fn change(edit: fn(String) -> Change, path: &str) -> Edit {
        Edit::Modify(edit(path.into()))
    }

    fn mkdir(path: String) -> Change {
        Change::Mkdir { path }
    }

    fn remove(path: String) -> Change {
        Change::Remove { path }
    }

    fn rename(path: &str, to: &str) -> Edit {
        Edit::Move(Operation::Rename {
            path: path.into(),
            to: to.into(),
        })
    }

    #[test]
    fn paths_are_normalised_and_listed_case_insensitively_ignoring_dots() {
        let mut disk = disk(
            &[("/a/z", "x"), ("/a/.Bravo", "x"), ("/a/.alpha", "x")],
            &[],
        );
        disk.edit(change(mkdir, "/a/Cat")).unwrap();
        let Ok(Answer::Entries(entries)) = disk.ask(|request| Message::List {
            request,
            path: "/a".into(),
        }) else {
            panic!("list")
        };
        let names: Vec<_> = entries.iter().map(|entry| entry.name.as_str()).collect();
        assert_eq!(names, [".alpha", ".Bravo", "Cat", "z"]);
        assert_eq!(disk.text("/a/Cat/../.Bravo").unwrap(), "x");
        assert!(!disk.exists("/a/.bravo"));
        assert_eq!(disk.text("/../a/z").unwrap_err(), "INVALID_PATH");
        assert_eq!(disk.text("a/z").unwrap_err(), "INVALID_PATH");
        let child = disk.edit(write("/a/z/child", "x")).unwrap_err();
        assert_eq!(child, "NOT_DIRECTORY");
        assert_eq!(disk.edit(change(remove, "/a")).unwrap_err(), "NOT_EMPTY");
        assert_eq!(
            disk.edit(rename("/a", "/a/b")).unwrap_err(),
            "INVALID_RENAME"
        );
    }

    #[test]
    fn saved_changes_restore_deletions_overwrites_and_renames() {
        let mut disk = disk(&[("/dir/file", "first"), ("/other", "other")], &[]);
        disk.edit(change(remove, "/dir/file")).unwrap();
        disk.edit(write("/dir/new", "new")).unwrap();
        disk.edit(rename("/dir", "/moved")).unwrap();
        disk.edit(change(remove, "/other")).unwrap();
        disk.edit(write("/other", "replacement")).unwrap();
        let mut state = disk.fs.save();
        state.changes = std::mem::take(&mut disk.saved);
        disk.fs = Files::restore(state).unwrap();
        assert_eq!(disk.text("/moved/new").unwrap(), "new");
        assert!(!disk.exists("/dir/file"));
        assert_eq!(disk.text("/other").unwrap(), "replacement");
        disk.edit(change(remove, "/moved/new")).unwrap();
        assert!(disk.saved.iter().all(|item| item.path() != "/moved/new"));
    }

    #[test]
    fn a_failed_save_keeps_the_last_revision_and_reports_the_error() {
        let mut disk = disk(&[("/base", "ab"), ("/lost", "z")], &["/home"]);
        disk.full = true;
        assert_eq!(disk.edit(write("/full", "x")).unwrap_err(), "QUOTA");
        assert!(!disk.exists("/full"));
        let Ok(Answer::Status(status)) = disk.ask(|request| Message::Status { request }) else {
            panic!("status")
        };
        assert_eq!(
            (status.revision, status.error.as_deref()),
            (0, Some("QUOTA"))
        );
        disk.full = false;
        disk.edit(rename("/base", "/copy")).unwrap();
        assert_eq!(disk.text("/copy").unwrap(), "ab");
        disk.base.clear();
        assert_eq!(disk.edit(rename("/lost", "/found")).unwrap_err(), "GONE");
        assert!(disk.exists("/lost") && !disk.exists("/found"));
    }

    #[test]
    fn concurrent_reads_share_one_fetch_and_commits_lock_the_revision() {
        let mut disk = disk(&[("/big", "abc")], &[]);
        let first = disk.fs.step(read(1)).unwrap();
        let second = disk.fs.step(read(2)).unwrap();
        assert!(matches!(first.as_slice(), [Effect::Fetch { .. }]));
        assert!(second.is_empty());
        let edits = vec![rename("/big", "/moved")];
        let staged = disk.fs.step(commit(3, edits)).unwrap();
        assert!(matches!(staged.as_slice(), []));
        let locked = disk.fs.step(commit(4, vec![write("/x", "x")])).unwrap();
        assert!(
            matches!(&locked[..], [Effect::Rejected { error, .. }] if error == "REVISION_LOCKED")
        );
        let filled = disk.fs.step(Message::Filled {
            path: "/big".into(),
            bytes: ByteBuf::from(b"ab".to_vec()),
        });
        let effects = filled.unwrap();
        let errors: Vec<_> = effects
            .iter()
            .filter_map(|effect| match effect {
                Effect::Rejected { error, .. } => Some(error.as_str()),
                _ => None,
            })
            .collect();
        assert_eq!(errors, ["SIZE_MISMATCH", "SIZE_MISMATCH", "SIZE_MISMATCH"]);
    }

    fn read(request: u32) -> Message {
        Message::Read {
            request,
            path: "/big".into(),
            revision: None,
        }
    }

    fn commit(request: u32, edits: Vec<Edit>) -> Message {
        Message::Commit {
            request,
            expected: 0,
            edits,
        }
    }
}
