use std::collections::{BTreeMap, BTreeSet, VecDeque};

use crate::{Contract, End, Id, Limits, Outcome, Platform, Right, State};

/// Aggregate capacity the deployment declares, and the share kept for control work (R04).
#[derive(Clone, Debug)]
pub struct Capacity {
    pub limits: Limits,
    pub memory_bytes: u64,
    pub threads: u64,
    pub outstanding_calls: u64,
    pub leases: u64,
    pub control_threads: u64,
    pub queue: u64,
    pub max_payload_bytes: u64,
    pub budget: u64,
}

#[derive(Debug)]
pub struct Process {
    pub module: Id,
    pub domain: Id,
    pub profile: Id,
    pub limits: Limits,
    pub needs: BTreeSet<(Id, Id)>,
    pub suspended: bool,
    pub threads: Vec<Id>,
    pub end: Option<(End, Option<i32>)>,
    pub last_code: Option<i32>,
    /// The initial thread has instantiated the image and returned, so handlers may enter.
    pub serving: bool,
    /// S05: services this process serves only as a template: each of their calls gets a fresh process of the module.
    pub per_call: BTreeSet<Id>,
}

#[derive(Debug)]
pub struct Thread {
    pub process: Id,
    pub state: State,
    pub suspended: bool,
    pub waiting: bool,
    pub control: bool,
    pub call: Option<Id>,
}

#[derive(Debug)]
pub struct Link {
    pub provider: Id,
    pub contract: Contract,
}

#[derive(Debug)]
pub struct Lease {
    pub process: Id,
    pub resource: Id,
    pub amount: u64,
}

/// One accepted invocation: who waits for it and which handler serves it (Q02).
#[derive(Clone, Debug)]
pub struct Call {
    pub consumer: Id,
    pub caller_thread: Id,
    pub provider: Id,
    pub handler: Option<Id>,
    pub delivered: bool,
    pub tick: u64,
}

pub struct Epoch {
    pub id: Id,
    pub policy: Id,
    pub capacity: Capacity,
    pub next: u64,
    pub processes: BTreeMap<Id, Process>,
    pub threads: BTreeMap<Id, Thread>,
    pub grants: BTreeMap<Id, Right>,
    pub links: BTreeMap<(Id, Id), Link>,
    pub leases: BTreeMap<Id, Lease>,
    pub calls: BTreeMap<Id, Call>,
    pub results: BTreeMap<Id, Vec<u8>>,
    /// Calls to a per-call template waiting for their own process: the entry and encoded input.
    pub unbound: BTreeMap<Id, (Id, Vec<u8>)>,
    pub ready: VecDeque<Id>,
}

impl Epoch {
    pub fn new(id: &str, policy: &str, capacity: Capacity) -> Self {
        Self {
            id: id.to_owned(),
            policy: policy.to_owned(),
            capacity,
            next: 0,
            processes: BTreeMap::new(),
            threads: BTreeMap::new(),
            grants: BTreeMap::new(),
            links: BTreeMap::new(),
            leases: BTreeMap::new(),
            calls: BTreeMap::new(),
            results: BTreeMap::new(),
            unbound: BTreeMap::new(),
            ready: VecDeque::new(),
        }
    }

    /// A fresh identifier, never reused within the epoch (K01).
    pub fn fresh(&mut self, kind: &str) -> Id {
        self.next += 1;
        format!("{}:{kind}:{}", self.id, self.next)
    }

    pub fn live_threads(&self) -> u64 {
        self.threads
            .values()
            .filter(|thread| thread.state != State::Terminated)
            .count() as u64
    }

    pub fn reserved(&self, resource: &str) -> u64 {
        self.leases
            .values()
            .filter(|lease| lease.resource == resource)
            .map(|lease| lease.amount)
            .sum()
    }

    pub fn reclaim(self, platform: &mut dyn Platform) -> Outcome<()> {
        for process in self
            .processes
            .values()
            .filter(|process| process.end.is_none())
        {
            platform.discard(&process.domain)?;
        }
        Ok(())
    }
}
