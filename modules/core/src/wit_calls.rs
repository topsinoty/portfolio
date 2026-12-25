use crate::journal::Outcome;
use crate::system::{Call, Reply};
use crate::wit::types;
use serde_bytes::ByteBuf;

impl From<Call> for types::Call {
    fn from(value: Call) -> Self {
        match value {
            Call::Status => Self::Status,
            Call::Stat { path } => Self::Stat(path),
            Call::Read { path } => Self::Read(path),
            Call::List { path } => Self::List(path),
            Call::Write { path, bytes } => Self::Write(types::WriteFile {
                path,
                bytes: bytes.into_vec(),
            }),
            Call::Workspace => Self::Workspace,
            Call::Clock => Self::Clock,
            Call::Spawn {
                path,
                args,
                cwd,
                env,
            } => Self::Spawn(types::Spawn {
                path,
                args,
                cwd,
                env: env.into_iter().collect(),
            }),
            Call::Wait { pid } => Self::Wait(pid),
            Call::Kill { pid } => Self::Kill(pid),
            Call::Chdir { path } => Self::Chdir(path),
        }
    }
}

impl From<types::Call> for Call {
    fn from(value: types::Call) -> Self {
        match value {
            types::Call::Status => Self::Status,
            types::Call::Stat(path) => Self::Stat { path },
            types::Call::Read(path) => Self::Read { path },
            types::Call::List(path) => Self::List { path },
            types::Call::Write(write) => Self::Write {
                path: write.path,
                bytes: ByteBuf::from(write.bytes),
            },
            types::Call::Workspace => Self::Workspace,
            types::Call::Clock => Self::Clock,
            types::Call::Spawn(spawn) => Self::Spawn {
                path: spawn.path,
                args: spawn.args,
                cwd: spawn.cwd,
                env: spawn.env.into_iter().collect(),
            },
            types::Call::Wait(pid) => Self::Wait { pid },
            types::Call::Kill(pid) => Self::Kill { pid },
            types::Call::Chdir(path) => Self::Chdir { path },
        }
    }
}

impl From<Reply> for types::Reply {
    fn from(value: Reply) -> Self {
        match value {
            Reply::Status(status) => Self::Status(status.into()),
            Reply::Info(info) => Self::Info(info.map(Into::into)),
            Reply::Bytes(bytes) => Self::Bytes(bytes.into_vec()),
            Reply::Entries(entries) => Self::Entries(entries.into_iter().map(Into::into).collect()),
            Reply::Revision(revision) => Self::Revision(revision),
            Reply::Workspace(workspace) => Self::Workspace(workspace.into()),
            Reply::Clock { now, time } => Self::Clock(types::Clock { now, time }),
            Reply::Spawned { pid } => Self::Spawned(pid),
            Reply::Exited { code } => Self::Exited(code),
            Reply::Cwd(cwd) => Self::Cwd(cwd),
            Reply::Done => Self::Done,
        }
    }
}

impl From<types::Reply> for Reply {
    fn from(value: types::Reply) -> Self {
        match value {
            types::Reply::Status(status) => Self::Status(status.into()),
            types::Reply::Info(info) => Self::Info(info.map(Into::into)),
            types::Reply::Bytes(bytes) => Self::Bytes(ByteBuf::from(bytes)),
            types::Reply::Entries(entries) => {
                Self::Entries(entries.into_iter().map(Into::into).collect())
            }
            types::Reply::Revision(revision) => Self::Revision(revision),
            types::Reply::Workspace(workspace) => Self::Workspace(workspace.into()),
            types::Reply::Clock(clock) => Self::Clock {
                now: clock.now,
                time: clock.time,
            },
            types::Reply::Spawned(pid) => Self::Spawned { pid },
            types::Reply::Exited(code) => Self::Exited { code },
            types::Reply::Cwd(cwd) => Self::Cwd(cwd),
            types::Reply::Done => Self::Done,
        }
    }
}

impl From<Outcome> for types::Outcome {
    fn from(value: Outcome) -> Self {
        match value {
            Outcome::Replied(reply) => Self::Replied(reply.into()),
            Outcome::Failed(error) => Self::Failed(error),
        }
    }
}

impl From<types::Outcome> for Outcome {
    fn from(value: types::Outcome) -> Self {
        match value {
            types::Outcome::Replied(reply) => Self::Replied(reply.into()),
            types::Outcome::Failed(error) => Self::Failed(error),
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::journal::Outcome;
    use crate::system::{
        Backend, Call, DirectoryEntry, FileInfo, FsStatus, Kind, Reply, Workspace,
    };
    use crate::wit::types;
    use serde_bytes::ByteBuf;

    fn round(call: Call) -> Call {
        types::Call::from(call).into()
    }

    fn back(reply: Reply) -> Reply {
        types::Reply::from(reply).into()
    }

    #[test]
    fn calls_and_replies_survive_the_interface() {
        let calls = [
            Call::Status,
            Call::Stat { path: "/a".into() },
            Call::Read { path: "/b".into() },
            Call::List { path: "/c".into() },
            Call::Write {
                path: "/d".into(),
                bytes: ByteBuf::from(vec![1, 2]),
            },
            Call::Workspace,
            Call::Clock,
            Call::Spawn {
                path: "/bin/x".into(),
                args: vec!["y".into()],
                cwd: "/".into(),
                env: [("HOME".to_owned(), "/home".to_owned())].into(),
            },
            Call::Wait { pid: 3 },
            Call::Kill { pid: 4 },
            Call::Chdir { path: "/e".into() },
        ];
        for call in calls {
            assert_eq!(round(call.clone()), call);
        }
        let replies = [
            Reply::Status(FsStatus {
                backend: Backend::Opfs,
                revision: 2,
                read_only: true,
                reason: Some("r".into()),
                error: None,
                free_bytes: Some(1.5),
                label: None,
            }),
            Reply::Info(Some(FileInfo {
                kind: Kind::Directory,
                size: 7,
            })),
            Reply::Bytes(ByteBuf::from(vec![9])),
            Reply::Entries(vec![DirectoryEntry {
                name: "n".into(),
                kind: Kind::File,
                size: 1,
            }]),
            Reply::Revision(5),
            Reply::Workspace(Workspace {
                base_release: "b".into(),
                changes: 1,
                backend: Backend::Indexeddb,
            }),
            Reply::Clock {
                now: 1.0,
                time: "t".into(),
            },
            Reply::Spawned { pid: 6 },
            Reply::Exited { code: -1 },
            Reply::Cwd("/".into()),
            Reply::Done,
        ];
        for reply in replies {
            assert_eq!(back(reply.clone()), reply);
        }
        let failed = Outcome::Failed("x".into());
        assert_eq!(Outcome::from(types::Outcome::from(failed.clone())), failed);
    }
}
