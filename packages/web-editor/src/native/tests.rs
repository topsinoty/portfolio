use crate::{Config, Editor, Effect, Message, Status};
use serde_bytes::ByteBuf;
use std::collections::BTreeMap;
use topsi_core::Package;
use topsi_core::system::{Backend, Call, FileInfo, FsStatus, Kind, Reply};

const NOTES: &str = "/home/visitor/notes.txt";

struct Disk {
    files: BTreeMap<String, Vec<u8>>,
    folders: Vec<String>,
    backend: Backend,
    read_only: bool,
    renders: usize,
}

fn disk(files: &[(&str, &str)], backend: Backend) -> Disk {
    Disk {
        files: files
            .iter()
            .map(|(path, text)| (path.to_string(), text.as_bytes().to_vec()))
            .collect(),
        folders: vec![],
        backend,
        read_only: false,
        renders: 0,
    }
}

impl Disk {
    fn answer(&mut self, call: Call) -> Result<Reply, String> {
        Ok(match call {
            Call::Status => Reply::Status(FsStatus {
                backend: self.backend,
                revision: 0,
                read_only: self.read_only,
                reason: None,
                error: None,
                free_bytes: None,
            }),
            Call::Stat { path } if self.folders.contains(&path) => Reply::Info(Some(FileInfo {
                kind: Kind::Directory,
                size: 0,
            })),
            Call::Stat { path } => Reply::Info(self.files.get(&path).map(|bytes| FileInfo {
                kind: Kind::File,
                size: bytes.len(),
            })),
            Call::Read { path } => Reply::Bytes(ByteBuf::from(self.files[&path].clone())),
            Call::Write { path, .. } if self.folders.contains(&path) => {
                return Err("IS_DIRECTORY".into());
            }
            Call::Write { path, bytes } => {
                self.files.insert(path, bytes.into_vec());
                Reply::Revision(1)
            }
            Call::List { .. } => return Err("UNSUPPORTED".into()),
        })
    }

    fn run(&mut self, editor: &mut Editor, message: Message) -> Vec<Effect> {
        let mut queue = editor.step(message).unwrap();
        let mut done = vec![];
        while let Some(effect) = queue.pop() {
            match effect {
                Effect::Call { request, call } => {
                    let next = match self.answer(call) {
                        Ok(reply) => Message::Replied { request, reply },
                        Err(error) => Message::Failed { request, error },
                    };
                    queue.extend(editor.step(next).unwrap());
                }
                Effect::Render(_) => self.renders += 1,
                other => done.push(other),
            }
        }
        done
    }
}

fn open(path: &str, line: Option<u32>) -> Message {
    Message::Open {
        path: path.into(),
        line,
    }
}

fn edit(value: &str) -> Message {
    Message::Edit {
        value: value.into(),
    }
}

fn editor() -> Editor {
    Editor::new(Config {}).unwrap()
}

#[test]
fn the_editor_opens_edits_and_saves_and_reports_memory_only_saves() {
    let mut disk = disk(&[(NOTES, "old")], Backend::Memory);
    let mut editor = editor();
    disk.run(&mut editor, open(NOTES, Some(3)));
    let state = editor.save();
    assert_eq!((state.value.as_str(), state.line), ("old", 3));
    disk.run(&mut editor, edit("new"));
    assert_eq!(editor.save().status, Status::Pending);
    let saved = disk.run(&mut editor, Message::Save);
    assert!(matches!(
        saved.as_slice(),
        [Effect::Saved {
            status: Status::Memory
        }]
    ));
    assert_eq!(disk.files[NOTES], b"new");
    assert_eq!(disk.renders, 3);
}

#[test]
fn a_missing_file_opens_empty_and_saves_as_a_new_file() {
    let mut disk = disk(&[], Backend::Opfs);
    let mut editor = editor();
    disk.run(&mut editor, open(NOTES, None));
    assert_eq!(editor.save().value, "");
    disk.run(&mut editor, edit("hello"));
    disk.run(&mut editor, Message::Save);
    assert_eq!(editor.save().status, Status::Saved);
}

#[test]
fn kernel_files_open_read_only_and_folders_are_refused() {
    let mut disk = disk(&[("/proc/1/status", "{}")], Backend::Memory);
    disk.folders.push("/home/visitor/sub".into());
    let mut editor = editor();
    disk.run(&mut editor, open("/proc/1/status", None));
    assert_eq!(editor.save().status, Status::ReadOnly);
    assert_eq!(editor.step(edit("x")).unwrap_err(), "READ_ONLY");
    let refused = disk.run(&mut editor, Message::Save);
    assert!(matches!(
        refused.as_slice(),
        [Effect::Saved {
            status: Status::Failed
        }]
    ));
    let folder = disk.run(&mut editor, open("/home/visitor/sub", None));
    assert!(matches!(folder.as_slice(), [Effect::Refused { .. }]));
}

#[test]
fn failed_saves_keep_the_text_and_show_the_error() {
    let mut locked = disk(&[], Backend::Memory);
    locked.read_only = true;
    let mut editor = editor();
    locked.run(&mut editor, open(NOTES, None));
    assert_eq!(editor.save().status, Status::ReadOnly);
    let mut disk = disk(&[], Backend::Memory);
    let mut other = self::editor();
    disk.run(&mut other, open(NOTES, None));
    disk.run(&mut other, edit("kept"));
    disk.folders.push(NOTES.into());
    disk.run(&mut other, Message::Save);
    let state = other.save();
    assert_eq!(
        (state.status, state.value.as_str()),
        (Status::Failed, "kept")
    );
    assert!(state.error.is_some());
}
