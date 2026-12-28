use std::collections::BTreeSet;

use crate::epoch::{Process, Thread};
use crate::{Caller, End, Epoch, Id, Limits, Outcome, Platform, Reason, State, reject};

/// What Spawn needs from the loader's staging: the verified image and its admitted ceiling.
pub struct Staged<'a> {
    pub module: &'a str,
    pub profile: &'a str,
    pub image: &'a [u8],
    pub limits: Limits,
    /// The target and action pairs the manifest declares: the most any grant may give this process (I01).
    pub needs: &'a [(Id, Id)],
}

impl Epoch {
    fn controls(&self, caller: &Caller, action: &str) -> bool {
        match caller {
            Caller::Controller | Caller::Loader => true,
            Caller::Process(id) => self.holds(id, "os.process#Process", action),
        }
    }

    /// K01: a fresh process and domain with one suspended initial thread. Nothing runs yet.
    pub fn spawn(
        &mut self,
        caller: &Caller,
        staged: &Staged,
        platform: &mut dyn Platform,
    ) -> Outcome<Id> {
        if !self.controls(caller, "Spawn") {
            return reject(Reason::Denied);
        }
        if self.live_threads() + 1
            > self
                .capacity
                .threads
                .saturating_sub(self.capacity.control_threads)
        {
            return reject(Reason::Exhausted);
        }
        let domain = platform.prepare(staged.profile, staged.image)?;
        let process = self.fresh("process");
        let thread = self.fresh("thread");
        self.processes.insert(
            process.clone(),
            Process {
                module: staged.module.to_owned(),
                domain,
                profile: staged.profile.to_owned(),
                limits: staged.limits,
                needs: staged.needs.iter().cloned().collect(),
                suspended: true,
                threads: vec![thread.clone()],
                end: None,
                last_code: None,
                serving: false,
                per_call: BTreeSet::new(),
            },
        );
        self.threads.insert(
            thread,
            Thread {
                process: process.clone(),
                state: State::Suspended,
                suspended: false,
                waiting: false,
                control: false,
                call: None,
            },
        );
        Ok(process)
    }

    /// K02: a new suspended thread at a declared entry, within the owner's thread limit.
    pub fn fork_thread(
        &mut self,
        caller: &Caller,
        process: &str,
        entry: &str,
        payload: &[u8],
        platform: &mut dyn Platform,
    ) -> Outcome<Id> {
        let own = matches!(caller, Caller::Process(id) if id == process);
        if !own && !self.controls(caller, "ForkThread") {
            return reject(Reason::Denied);
        }
        let Some(owner) = self.processes.get(process) else {
            return reject(Reason::Missing);
        };
        if owner.end.is_some() {
            return reject(Reason::Closed);
        }
        let live = owner
            .threads
            .iter()
            .filter(|id| {
                self.threads
                    .get(*id)
                    .is_some_and(|thread| thread.state != State::Terminated)
            })
            .count() as u64;
        if live + 1 > owner.limits.threads
            || self.live_threads() + 1
                > self
                    .capacity
                    .threads
                    .saturating_sub(self.capacity.control_threads)
        {
            return reject(Reason::Exhausted);
        }
        let domain = owner.domain.clone();
        let suspended = owner.suspended;
        let thread = self.fresh("thread");
        platform.transfer(&domain, &thread, Some(entry), payload)?;
        self.threads.insert(
            thread.clone(),
            Thread {
                process: process.to_owned(),
                state: State::Suspended,
                suspended: false,
                waiting: false,
                control: false,
                call: None,
            },
        );
        if let Some(owner) = self.processes.get_mut(process) {
            owner.threads.push(thread.clone());
        }
        if !suspended {
            self.release(&thread);
        }
        Ok(thread)
    }

    pub fn inspect(&self, target: &str) -> Outcome<State> {
        if let Some(thread) = self.threads.get(target) {
            return Ok(thread.state);
        }
        match self.processes.get(target) {
            Some(process) if process.end.is_some() => Ok(State::Terminated),
            Some(process) if process.suspended => Ok(State::Suspended),
            Some(_) => Ok(State::Active),
            None => reject(Reason::Missing),
        }
    }

    /// K04: suspensions of processes and threads are independent and idempotent.
    pub fn suspend(&mut self, caller: &Caller, target: &str) -> Outcome<()> {
        self.authorize_target(caller, target, "Suspend")?;
        if let Some(process) = self.processes.get_mut(target) {
            process.suspended = true;
        } else if let Some(thread) = self.threads.get_mut(target) {
            thread.suspended = true;
        }
        self.settle();
        Ok(())
    }

    /// K04 and K07: resume a live target. The first process resume opens its startup gate.
    pub fn resume(&mut self, caller: &Caller, target: &str) -> Outcome<()> {
        self.authorize_target(caller, target, "Resume")?;
        if let Some(process) = self.processes.get_mut(target) {
            process.suspended = false;
        } else if let Some(thread) = self.threads.get_mut(target) {
            thread.suspended = false;
        }
        self.settle();
        Ok(())
    }

    fn authorize_target(&self, caller: &Caller, target: &str, action: &str) -> Outcome<()> {
        let owner = self
            .threads
            .get(target)
            .map_or(target, |thread| thread.process.as_str());
        let own = matches!(caller, Caller::Process(id) if id == owner);
        if !own && !self.controls(caller, action) {
            return reject(Reason::Denied);
        }
        match self.inspect(target)? {
            State::Terminated => reject(Reason::Closed),
            _ => Ok(()),
        }
    }

    /// K05: the retained outcome. Waiting on oneself is a CONFLICT.
    pub fn wait(&self, caller: &Caller, process: &str) -> Outcome<Option<(End, Option<i32>)>> {
        if matches!(caller, Caller::Process(id) if id == process) {
            return reject(Reason::Conflict);
        }
        if !self.controls(caller, "Wait") {
            return reject(Reason::Denied);
        }
        self.processes
            .get(process)
            .map_or_else(|| reject(Reason::Missing), |found| Ok(found.end))
    }

    /// K06: stop every thread, close links that depend on it and reclaim its allocations.
    pub fn kill(
        &mut self,
        caller: &Caller,
        process: &str,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        if !self.controls(caller, "Kill") {
            return reject(Reason::Denied);
        }
        self.end(process, End::Killed, None, platform)
    }

    pub fn end(
        &mut self,
        process: &str,
        end: End,
        code: Option<i32>,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let Some(found) = self.processes.get_mut(process) else {
            return reject(Reason::Missing);
        };
        if found.end.is_some() {
            return reject(Reason::Closed);
        }
        found.end = Some((end, if end == End::Exited { code } else { None }));
        let domain = found.domain.clone();
        let threads = found.threads.clone();
        for id in &threads {
            if let Some(thread) = self.threads.get_mut(id) {
                thread.state = State::Terminated;
            }
        }
        self.ready.retain(|id| !threads.contains(id));
        self.leases.retain(|_, lease| lease.process != process);
        self.grants.retain(|_, right| right.subject != process);
        self.close_process_links(process, platform)?;
        platform.discard(&domain)
    }
}
