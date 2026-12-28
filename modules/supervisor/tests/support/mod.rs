use std::collections::BTreeMap;

use os_contracts::os::types::types::{Contract, End, Error, Id, Reason, State};
use os_contracts::rejected;
use os_supervisor::watch::Port;

/// Processes as the kernel reports them, roles as the loader serves them, and every request in order.
#[derive(Default)]
pub struct Fake {
    pub states: BTreeMap<Id, State>,
    pub ends: BTreeMap<Id, End>,
    pub serving: BTreeMap<Id, Id>,
    pub calls: Vec<String>,
    pub records: Vec<String>,
    /// Kill returns but the process never ends: cleanup cannot be confirmed.
    pub stuck: bool,
}

impl Fake {
    pub fn with(process: &str, state: State) -> Self {
        let mut fake = Self::default();
        fake.states.insert(process.into(), state);
        fake.serving.insert("os.files#Files".into(), process.into());
        fake
    }

    pub fn count(&self, call: &str) -> usize {
        self.calls
            .iter()
            .filter(|found| found.starts_with(call))
            .count()
    }
}

impl Port for Fake {
    fn inspect(&mut self, target: &str) -> Result<State, Error> {
        self.calls.push(format!("inspect {target}"));
        self.states
            .get(target)
            .copied()
            .ok_or_else(|| rejected(Reason::Missing))
    }
    fn suspend(&mut self, target: &str) -> Result<(), Error> {
        self.calls.push(format!("suspend {target}"));
        self.states.insert(target.into(), State::Suspended);
        Ok(())
    }
    fn kill(&mut self, process: &str) -> Result<(), Error> {
        self.calls.push(format!("kill {process}"));
        if !self.stuck {
            self.states.insert(process.into(), State::Terminated);
            self.ends.insert(process.into(), End::Killed);
        }
        Ok(())
    }
    fn wait(&mut self, process: &str) -> Result<End, Error> {
        self.calls.push(format!("wait {process}"));
        self.ends
            .get(process)
            .copied()
            .ok_or_else(|| rejected(Reason::Busy))
    }
    fn require(&mut self, role: &Contract) -> Result<Id, Error> {
        self.calls.push(format!("require {}", role.service));
        Ok(role.service.clone())
    }
    fn locate(&mut self, instance: &str) -> Result<Id, Error> {
        self.serving
            .get(instance)
            .cloned()
            .ok_or_else(|| rejected(Reason::Missing))
    }
    fn record(&mut self, detail: &str) -> Result<(), Error> {
        self.records.push(detail.into());
        Ok(())
    }
}
