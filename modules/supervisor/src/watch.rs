use std::collections::BTreeMap;

use os_contracts::os::types::types::{Contract, End, Error, Id, Reason, State};
use os_contracts::{LAST_TICK, rejected};

/// How often one role is required again after its provider hung, in the supervisor's lifetime.
pub const RESTARTS: u64 = 3;

/// What the supervisor asks of the kernel, the loader and the journal, each through a granted import.
pub trait Port {
    fn inspect(&mut self, target: &str) -> Result<State, Error>;
    fn suspend(&mut self, target: &str) -> Result<(), Error>;
    fn kill(&mut self, process: &str) -> Result<(), Error>;
    fn wait(&mut self, process: &str) -> Result<End, Error>;
    fn require(&mut self, role: &Contract) -> Result<Id, Error>;
    fn locate(&mut self, instance: &str) -> Result<Id, Error>;
    fn record(&mut self, detail: &str) -> Result<(), Error>;
}

/// One observation, bound to the process that asked for it.
pub struct Watch {
    pub target: Id,
    pub interval: u64,
    pub deadline: u64,
    pub role: Option<Contract>,
}

#[derive(Default)]
pub struct Watches {
    next: u64,
    live: BTreeMap<Id, Watch>,
    restarted: Vec<Contract>,
}

/// P02: a deadline is interval ticks after the kernel accepted the call, and never past the last tick.
fn deadline(tick: u64, interval: u64) -> Result<u64, Error> {
    tick.checked_add(interval)
        .filter(|deadline| interval > 0 && *deadline <= LAST_TICK)
        .ok_or_else(|| rejected(Reason::Invalid))
}

impl Watches {
    /// S09: a process watches only itself, and names only a role it serves.
    pub fn watch(
        &mut self,
        caller: &str,
        tick: u64,
        process: &str,
        interval: u64,
        role: Option<Contract>,
        port: &mut dyn Port,
    ) -> Result<Id, Error> {
        if caller != process {
            return Err(rejected(Reason::Denied));
        }
        let deadline = deadline(tick, interval)?;
        if let Some(role) = &role {
            let instance = port.require(role)?;
            if port.locate(&instance)? != caller {
                return Err(rejected(Reason::Denied));
            }
        }
        self.next += 1;
        let id = format!("watch-{}", self.next);
        let watch = Watch {
            target: caller.into(),
            interval,
            deadline,
            role,
        };
        self.live.insert(id.clone(), watch);
        Ok(id)
    }

    fn owned(&mut self, caller: &str, watch: &str) -> Result<&mut Watch, Error> {
        match self.live.get_mut(watch) {
            None => Err(rejected(Reason::Missing)),
            Some(found) if found.target != caller => Err(rejected(Reason::Denied)),
            Some(found) => Ok(found),
        }
    }

    /// S09: only the target renews its own deadline. A renewal that arrives late still proves progress.
    pub fn progress(&mut self, caller: &str, tick: u64, watch: &str) -> Result<(), Error> {
        let found = self.owned(caller, watch)?;
        found.deadline = deadline(tick, found.interval)?;
        Ok(())
    }

    pub fn unwatch(&mut self, caller: &str, watch: &str) -> Result<(), Error> {
        self.owned(caller, watch)?;
        self.live.remove(watch);
        Ok(())
    }

    /// S09, D05: each due watch ends here, so its target is investigated and reported once.
    pub fn investigate(&mut self, tick: u64, port: &mut dyn Port) -> Result<(), Error> {
        let (due, live) = std::mem::take(&mut self.live)
            .into_iter()
            .partition(|(_, found)| found.deadline <= tick);
        self.live = live;
        let mut reported = Ok(());
        for (_, found) in due {
            let finding = self.examine(&found, port);
            reported = reported.and(port.record(&finding));
        }
        reported
    }

    /// Expiry is no proof of death: inspect first, stop only a live target, restart only a confirmed end.
    fn examine(&mut self, found: &Watch, port: &mut dyn Port) -> String {
        let target = &found.target;
        let state = match port.inspect(target) {
            Ok(state) => state,
            Err(error) => {
                return format!("{target} missed its deadline and cannot be inspected: {error:?}");
            }
        };
        let stopped = state == State::Terminated
            || port
                .suspend(target)
                .and_then(|()| port.kill(target))
                .is_ok();
        let end = match port.wait(target) {
            Ok(end) => end,
            Err(error) => {
                return format!(
                    "{target} missed its deadline while {state:?}; stop requested: {stopped}; cleanup unconfirmed ({error:?}), so it is not restarted"
                );
            }
        };
        let restart = self.restart(found.role.as_ref(), port);
        format!("{target} missed its deadline while {state:?}; ended {end:?}; {restart}")
    }

    fn restart(&mut self, role: Option<&Contract>, port: &mut dyn Port) -> String {
        let Some(role) = role else {
            return "no role to restart".into();
        };
        let attempts = self.restarted.iter().filter(|done| *done == role).count() as u64;
        if attempts >= RESTARTS {
            return format!("{} not restarted: {RESTARTS} restarts used", role.service);
        }
        self.restarted.push(role.clone());
        match port.require(role) {
            Ok(instance) => format!("{} restarted as {instance}", role.service),
            Err(error) => format!("{} restart failed: {error:?}", role.service),
        }
    }
}
