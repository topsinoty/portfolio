use crate::system::{Call, DirectoryEntry, FileInfo, Reply};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
#[cfg(feature = "bindgen")]
use tsify::Tsify;

#[derive(Clone, Debug, PartialEq)]
pub enum Stop {
    Missing,
    Failed(String),
}

pub type Fetched<T> = Result<T, Stop>;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Replied(Reply),
    Failed(String),
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[cfg_attr(feature = "bindgen", tsify(hashmap_as_object))]
pub struct Journal {
    known: Vec<(Call, Outcome)>,
    wanted: Vec<Call>,
    pending: BTreeMap<u32, Call>,
    detached: BTreeSet<u32>,
    last: u32,
}

pub trait Waiting {
    fn waiting(&self) -> bool;
}

impl Waiting for Stop {
    fn waiting(&self) -> bool {
        *self == Stop::Missing
    }
}

pub fn gather<T, E: Waiting>(items: impl IntoIterator<Item = Result<T, E>>) -> Result<Vec<T>, E> {
    let mut values = Vec::new();
    let mut waiting = None;
    for item in items {
        match item {
            Ok(value) => values.push(value),
            Err(stop) if stop.waiting() => waiting = Some(stop),
            Err(stop) => return Err(stop),
        }
    }
    waiting.map_or(Ok(values), Err)
}

fn unexpected<T>() -> Fetched<T> {
    Err(Stop::Failed("UNEXPECTED_REPLY".into()))
}

impl Journal {
    pub fn answer(&mut self, call: Call) -> Fetched<Outcome> {
        if let Some((_, outcome)) = self.known.iter().find(|(known, _)| *known == call) {
            return Ok(outcome.clone());
        }
        if !self.wanted.contains(&call) {
            self.wanted.push(call);
        }
        Err(Stop::Missing)
    }

    pub fn fetch(&mut self, call: Call) -> Fetched<Reply> {
        match self.answer(call)? {
            Outcome::Replied(reply) => Ok(reply),
            Outcome::Failed(error) => Err(Stop::Failed(error)),
        }
    }

    pub fn stat(&mut self, path: &str) -> Fetched<Option<FileInfo>> {
        match self.fetch(Call::Stat { path: path.into() })? {
            Reply::Info(info) => Ok(info),
            _ => unexpected(),
        }
    }

    pub fn list(&mut self, path: &str) -> Fetched<Vec<DirectoryEntry>> {
        match self.fetch(Call::List { path: path.into() })? {
            Reply::Entries(entries) => Ok(entries),
            _ => unexpected(),
        }
    }

    pub fn text(&mut self, path: &str) -> Fetched<String> {
        match self.fetch(Call::Read { path: path.into() })? {
            Reply::Bytes(bytes) => Ok(String::from_utf8_lossy(&bytes).into_owned()),
            _ => unexpected(),
        }
    }

    pub fn optional_text(&mut self, path: &str) -> Fetched<Option<String>> {
        match self.stat(path)? {
            Some(_) => self.text(path).map(Some),
            None => Ok(None),
        }
    }

    pub fn requests(&mut self) -> Vec<(u32, Call)> {
        let mut wanted = std::mem::take(&mut self.wanted);
        wanted.retain(|call| !self.pending.values().any(|pending| pending == call));
        wanted.into_iter().map(|call| self.send(call)).collect()
    }

    pub fn send(&mut self, call: Call) -> (u32, Call) {
        self.last += 1;
        self.pending.insert(self.last, call.clone());
        (self.last, call)
    }

    pub fn send_detached(&mut self, call: Call) -> (u32, Call) {
        let request = self.send(call);
        self.detached.insert(request.0);
        request
    }

    pub fn settle(&mut self, request: u32, outcome: Outcome) -> bool {
        let detached = self.detached.remove(&request);
        if let Some(call) = self.pending.remove(&request).filter(|_| !detached) {
            self.known.push((call, outcome));
        }
        !detached && self.pending.keys().all(|key| self.detached.contains(key))
    }

    pub fn forget(&mut self) {
        self.known.clear();
        self.wanted.clear();
    }

    pub fn find(&self, matches: impl Fn(&Call, &Outcome) -> bool) -> Option<&(Call, Outcome)> {
        self.known
            .iter()
            .find(|(call, outcome)| matches(call, outcome))
    }
}

#[cfg(feature = "component")]
impl From<Journal> for crate::wit::types::Journal {
    fn from(value: Journal) -> Self {
        Self {
            known: value
                .known
                .into_iter()
                .map(|(call, outcome)| (call.into(), outcome.into()))
                .collect(),
            wanted: value.wanted.into_iter().map(Into::into).collect(),
            pending: value
                .pending
                .into_iter()
                .map(|(id, call)| (id, call.into()))
                .collect(),
            detached: value.detached.into_iter().collect(),
            last: value.last,
        }
    }
}

#[cfg(feature = "component")]
impl From<crate::wit::types::Journal> for Journal {
    fn from(value: crate::wit::types::Journal) -> Self {
        Self {
            known: value
                .known
                .into_iter()
                .map(|(call, outcome)| (call.into(), outcome.into()))
                .collect(),
            wanted: value.wanted.into_iter().map(Into::into).collect(),
            pending: value
                .pending
                .into_iter()
                .map(|(id, call)| (id, call.into()))
                .collect(),
            detached: value.detached.into_iter().collect(),
            last: value.last,
        }
    }
}
