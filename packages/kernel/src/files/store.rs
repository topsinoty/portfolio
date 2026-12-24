use crate::files::transaction::Transaction;
use crate::files::tree::{Node, Result, Tree, normalize};
use crate::files::volume::Volume;
use crate::files::{Answer, Edit, FilesEffect, FilesMessage, IndexedFile, State};
use serde_bytes::ByteBuf;
use std::collections::BTreeMap;
use topsi_core::Package;
use topsi_core::system::Backend;

enum Waiter {
    Read { request: u32, size: usize },
    Copy { path: String },
}

struct Commit {
    request: u32,
    expected: u32,
    remaining: usize,
}

pub struct Files {
    pub(crate) index: Vec<IndexedFile>,
    directories: Vec<String>,
    pub(crate) kept: Option<String>,
    pub(crate) volume: Volume,
    pub(crate) error: Option<String>,
    pub(crate) backend: Backend,
    pub(crate) reason: Option<String>,
    waiting: BTreeMap<String, Vec<Waiter>>,
    commit: Option<Commit>,
    pub(super) transactions: BTreeMap<u32, Transaction>,
}

pub(crate) fn reply(
    request: u32,
    answer: std::result::Result<Answer, impl Into<String>>,
) -> FilesEffect {
    match answer {
        Ok(answer) => FilesEffect::Reply { request, answer },
        Err(error) => FilesEffect::Rejected {
            request,
            error: error.into(),
        },
    }
}

impl Files {
    fn wait(&mut self, source: &str, waiter: Waiter, effects: &mut Vec<FilesEffect>) {
        let queue = self.waiting.entry(source.into()).or_default();
        if queue.is_empty() {
            effects.push(FilesEffect::Fetch {
                path: source.into(),
            });
        }
        queue.push(waiter);
    }

    fn read(
        &mut self,
        request: u32,
        path: &str,
        revision: Option<u32>,
    ) -> Result<Vec<FilesEffect>> {
        let path = normalize(path)?;
        let tree = self.volume.at(revision.unwrap_or(self.volume.revision))?;
        let mut effects = Vec::new();
        match tree.0.get(&path) {
            Some(Node::File(bytes)) => effects.push(FilesEffect::Reply {
                request,
                answer: Answer::Bytes(ByteBuf::from(bytes.to_vec())),
            }),
            Some(Node::Base { source, size }) => {
                let (source, size) = (source.clone(), *size);
                self.wait(&source, Waiter::Read { request, size }, &mut effects);
            }
            Some(Node::Directory) => return Err("IS_DIRECTORY"),
            None => return Err("NOT_FOUND"),
        }
        Ok(effects)
    }

    pub(crate) fn commit(
        &mut self,
        request: u32,
        expected: u32,
        edits: Vec<Edit>,
    ) -> Result<Vec<FilesEffect>> {
        if edits.is_empty() {
            self.volume.stage(expected, edits)?;
            return Ok(vec![FilesEffect::Reply {
                request,
                answer: Answer::Revision(self.volume.revision),
            }]);
        }
        let copies = self.volume.stage(expected, edits)?;
        self.commit = Some(Commit {
            request,
            expected,
            remaining: copies.len(),
        });
        let mut effects = Vec::new();
        for copy in copies {
            self.wait(&copy.source, Waiter::Copy { path: copy.path }, &mut effects);
        }
        if self
            .commit
            .as_ref()
            .is_some_and(|commit| commit.remaining == 0)
        {
            effects.push(self.persist()?);
        }
        Ok(effects)
    }

    fn current(&self, request: u32) -> Result<()> {
        match &self.commit {
            Some(commit) if commit.request == request => Ok(()),
            _ => Err("NO_TRANSACTION"),
        }
    }

    fn persist(&self) -> Result<FilesEffect> {
        let commit = self.commit.as_ref().ok_or("NO_TRANSACTION")?;
        Ok(FilesEffect::Persist {
            request: commit.request,
            expected: commit.expected,
            revision: commit.expected + 1,
            changes: self.volume.changes(true)?,
        })
    }

    fn abort(&mut self, error: String) -> Result<Vec<FilesEffect>> {
        let commit = self.commit.take().ok_or("NO_TRANSACTION")?;
        self.volume.finish(false)?;
        for queue in self.waiting.values_mut() {
            queue.retain(|waiter| matches!(waiter, Waiter::Read { .. }));
        }
        self.waiting.retain(|_, queue| !queue.is_empty());
        self.error = Some(error.clone());
        Ok(vec![FilesEffect::Rejected {
            request: commit.request,
            error,
        }])
    }

    fn filled(
        &mut self,
        source: &str,
        bytes: std::result::Result<&[u8], &str>,
    ) -> Result<Vec<FilesEffect>> {
        let mut effects = Vec::new();
        let mut failure = None;
        let mut copied = false;
        for waiter in self.waiting.remove(source).unwrap_or_default() {
            match (waiter, bytes) {
                (Waiter::Read { request, size }, Ok(bytes)) if bytes.len() != size => {
                    effects.push(reply(request, Err("SIZE_MISMATCH")))
                }
                (Waiter::Read { request, .. }, bytes) => effects.push(reply(
                    request,
                    bytes.map(|bytes| Answer::Bytes(ByteBuf::from(bytes))),
                )),
                (Waiter::Copy { path }, Ok(bytes)) => match self.volume.fill(&path, bytes.to_vec())
                {
                    Ok(()) => {
                        copied = true;
                        if let Some(commit) = self.commit.as_mut() {
                            commit.remaining -= 1;
                        }
                    }
                    Err(error) => failure = Some(error.to_string()),
                },
                (Waiter::Copy { .. }, Err(error)) => failure = Some(error.into()),
            }
        }
        if let Some(error) = failure {
            effects.extend(self.abort(error)?);
        } else if copied
            && self
                .commit
                .as_ref()
                .is_some_and(|commit| commit.remaining == 0)
        {
            effects.push(self.persist()?);
        }
        Ok(effects)
    }
}

impl Package for Files {
    type Config = State;
    type Message = FilesMessage;
    type Effect = FilesEffect;
    type State = State;
    type Error = &'static str;

    fn new(state: State) -> Result<Self> {
        let tree = Tree::new(state.index.clone(), state.directories.clone())?;
        Ok(Self {
            volume: Volume::new(tree, state.changes, state.revision, state.read_only)?,
            index: state.index,
            directories: state.directories,
            kept: state.kept,
            error: state.error,
            backend: state.backend,
            reason: state.reason,
            waiting: BTreeMap::new(),
            commit: None,
            transactions: BTreeMap::new(),
        })
    }

    fn step(&mut self, message: FilesMessage) -> Result<Vec<FilesEffect>> {
        match message {
            FilesMessage::Read {
                request,
                path,
                revision,
            } => Ok(self
                .read(request, &path, revision)
                .unwrap_or_else(|error| vec![reply(request, Err(error))])),
            FilesMessage::Commit {
                request,
                expected,
                edits,
            } => Ok(self
                .commit(request, expected, edits)
                .unwrap_or_else(|error| vec![reply(request, Err(error))])),
            FilesMessage::Filled { path, bytes } => self.filled(&path, Ok(&bytes)),
            FilesMessage::Unavailable { path, error } => self.filled(&path, Err(&error)),
            FilesMessage::Persisted { request } => {
                self.current(request)?;
                self.commit = None;
                self.error = None;
                let revision = self.volume.finish(true)?;
                Ok(vec![FilesEffect::Reply {
                    request,
                    answer: Answer::Revision(revision),
                }])
            }
            FilesMessage::Unsaved { request, error } => {
                self.current(request)?;
                self.abort(error)
            }
            message @ (FilesMessage::BeginTransaction { .. }
            | FilesMessage::ReadTransaction { .. }
            | FilesMessage::WriteTransaction { .. }
            | FilesMessage::RemoveTransaction { .. }
            | FilesMessage::TakeTransaction { .. }
            | FilesMessage::DropTransaction { .. }) => self.transaction(message),
            FilesMessage::Reset { request, expected } => Ok(self
                .reset(request, expected)
                .unwrap_or_else(|error| vec![reply(request, Err(error))])),
            FilesMessage::Stat { request, .. }
            | FilesMessage::List { request, .. }
            | FilesMessage::Paths { request, .. }
            | FilesMessage::Status { request }
            | FilesMessage::Changes { request }
            | FilesMessage::Indexed { request, .. } => {
                Ok(vec![reply(request, self.answer(&message))])
            }
        }
    }

    fn save(&self) -> State {
        State {
            index: self.index.clone(),
            directories: self.directories.clone(),
            kept: self.kept.clone(),
            changes: self.volume.changes(false).unwrap_or_default(),
            revision: self.volume.revision,
            read_only: self.volume.read_only,
            error: self.error.clone(),
            backend: self.backend,
            reason: self.reason.clone(),
        }
    }

    fn restore(state: State) -> Result<Self> {
        Self::new(state)
    }
}
