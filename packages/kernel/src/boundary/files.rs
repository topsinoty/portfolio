use crate::files::{Answer, FilesEffect, FilesMessage, IndexedFile, State};
use crate::files_wit as wit;
use serde_bytes::ByteBuf;
use topsi_core::wit::{count, size};

pub fn state(value: State) -> wit::FilesState {
    wit::FilesState {
        index: value
            .index
            .into_iter()
            .map(|file| wit::IndexedFile {
                path: file.path,
                size: count(file.size),
            })
            .collect(),
        directories: value.directories,
        kept: value.kept,
        changes: value.changes.into_iter().map(Into::into).collect(),
        revision: value.revision,
        read_only: value.read_only,
        error: value.error,
        backend: value.backend.into(),
        reason: value.reason,
    }
}

pub fn restored(value: wit::FilesState) -> State {
    State {
        index: value
            .index
            .into_iter()
            .map(|file| IndexedFile {
                path: file.path,
                size: size(file.size),
            })
            .collect(),
        directories: value.directories,
        kept: value.kept,
        changes: value.changes.into_iter().map(Into::into).collect(),
        revision: value.revision,
        read_only: value.read_only,
        error: value.error,
        backend: value.backend.into(),
        reason: value.reason,
    }
}

pub fn message(value: wit::FilesMessage) -> FilesMessage {
    use wit::FilesMessage as W;
    match value {
        W::Read(wit::Read {
            request,
            path,
            revision,
        }) => FilesMessage::Read {
            request,
            path,
            revision,
        },
        W::Stat(wit::RequestPath { request, path }) => FilesMessage::Stat { request, path },
        W::List(wit::RequestPath { request, path }) => FilesMessage::List { request, path },
        W::Paths(wit::Paths { request, revision }) => FilesMessage::Paths { request, revision },
        W::Status(request) => FilesMessage::Status { request },
        W::Changes(request) => FilesMessage::Changes { request },
        W::Indexed(wit::RequestPath { request, path }) => FilesMessage::Indexed { request, path },
        W::Reset(reset) => FilesMessage::Reset {
            request: reset.request,
            expected: reset.expected.into_iter().map(Into::into).collect(),
        },
        W::Commit(commit) => FilesMessage::Commit {
            request: commit.request,
            expected: commit.expected,
            edits: commit.edits.into_iter().map(Into::into).collect(),
        },
        W::Filled(wit::Filled { path, bytes }) => FilesMessage::Filled {
            path,
            bytes: ByteBuf::from(bytes),
        },
        W::Unavailable(wit::Unavailable { path, error }) => {
            FilesMessage::Unavailable { path, error }
        }
        W::Persisted(request) => FilesMessage::Persisted { request },
        W::Unsaved(wit::Unsaved { request, error }) => FilesMessage::Unsaved { request, error },
        W::BeginTransaction(begin) => FilesMessage::BeginTransaction {
            id: begin.id,
            revision: begin.revision,
            entries: begin
                .entries
                .into_iter()
                .map(|(path, bytes)| (path, ByteBuf::from(bytes)))
                .collect(),
        },
        W::ReadTransaction(wit::TransactionPath { id, path }) => {
            FilesMessage::ReadTransaction { id, path }
        }
        W::WriteTransaction(wit::WriteTransaction { id, path, value }) => {
            FilesMessage::WriteTransaction {
                id,
                path,
                value: ByteBuf::from(value),
            }
        }
        W::RemoveTransaction(wit::TransactionPath { id, path }) => {
            FilesMessage::RemoveTransaction { id, path }
        }
        W::TakeTransaction(id) => FilesMessage::TakeTransaction { id },
        W::DropTransaction(id) => FilesMessage::DropTransaction { id },
    }
}

fn answer(value: Answer) -> wit::Answer {
    match value {
        Answer::Bytes(bytes) => wit::Answer::Bytes(bytes.into_vec()),
        Answer::Info(info) => wit::Answer::Info(info.map(Into::into)),
        Answer::Entries(entries) => {
            wit::Answer::Entries(entries.into_iter().map(Into::into).collect())
        }
        Answer::Paths(paths) => wit::Answer::Paths(paths),
        Answer::Revision(revision) => wit::Answer::Revision(revision),
        Answer::Status(status) => wit::Answer::Status(status.into()),
        Answer::Indexed(indexed) => wit::Answer::Indexed(indexed),
        Answer::Changes(changes) => {
            wit::Answer::Changes(changes.into_iter().map(Into::into).collect())
        }
    }
}

pub fn effect(value: FilesEffect) -> wit::FilesEffect {
    use wit::FilesEffect as W;
    match value {
        FilesEffect::Reply {
            request,
            answer: reply,
        } => W::Reply(wit::Reply {
            request,
            answer: answer(reply),
        }),
        FilesEffect::Rejected { request, error } => W::Rejected(wit::Rejected { request, error }),
        FilesEffect::Fetch { path } => W::Fetch(path),
        FilesEffect::Persist {
            request,
            expected,
            revision,
            changes,
        } => W::Persist(wit::Persist {
            request,
            expected,
            revision,
            changes: changes.into_iter().map(Into::into).collect(),
        }),
        FilesEffect::TransactionBegun { id } => W::TransactionBegun(id),
        FilesEffect::TransactionValue { id, value } => W::TransactionValue(wit::TransactionValue {
            id,
            value: value.map(ByteBuf::into_vec),
        }),
        FilesEffect::TransactionChanged { id } => W::TransactionChanged(id),
        FilesEffect::TransactionEdits {
            id,
            revision,
            edits,
        } => W::TransactionEdits(wit::TransactionEdits {
            id,
            revision,
            edits: edits.into_iter().map(Into::into).collect(),
        }),
        FilesEffect::TransactionDropped { id } => W::TransactionDropped(id),
    }
}
