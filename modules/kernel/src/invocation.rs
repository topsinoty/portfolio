use crate::{Caller, Epoch, Id, Outcome, Platform, Reason, reject};

impl Epoch {
    /// S05: the loader marks a service of a provider whose every call runs in its own process.
    pub fn isolate(&mut self, caller: &Caller, process: &str, service: &str) -> Outcome<()> {
        if !matches!(caller, Caller::Loader | Caller::Controller) {
            return reject(Reason::Denied);
        }
        let Some(found) = self.processes.get_mut(process) else {
            return reject(Reason::Missing);
        };
        found.per_call.insert(service.to_owned());
        Ok(())
    }

    pub fn isolated(&self, process: &str, service: &str) -> bool {
        self.processes
            .get(process)
            .is_some_and(|found| found.per_call.contains(service))
    }

    /// Calls still waiting for a process of their own, with the template they were routed to.
    pub fn unbound(&self) -> Vec<(Id, Id)> {
        self.unbound
            .keys()
            .filter_map(|call| {
                self.calls
                    .get(call)
                    .map(|record| (call.clone(), record.provider.clone()))
            })
            .collect()
    }

    /// Start the waiting call in the process the loader built for it alone.
    pub fn bind(
        &mut self,
        caller: &Caller,
        call: &str,
        process: &str,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        if !matches!(caller, Caller::Loader | Caller::Controller) {
            return reject(Reason::Denied);
        }
        let Some((entry, payload)) = self.unbound.remove(call) else {
            return reject(Reason::Missing);
        };
        let thread = self.fork_thread(&Caller::Loader, process, &entry, &payload, platform)?;
        if let Some(found) = self.threads.get_mut(&thread) {
            found.call = Some(call.to_owned());
        }
        if let Some(record) = self.calls.get_mut(call) {
            record.provider = process.to_owned();
            record.handler = Some(thread);
        }
        self.settle();
        Ok(())
    }

    /// End a waiting call that could not get a process of its own.
    pub fn refuse(
        &mut self,
        call: &str,
        error: &crate::Error,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        self.unbound.remove(call);
        let Some(record) = self.calls.remove(call) else {
            return Ok(());
        };
        self.fail(call, &record, error, platform)
    }
}
