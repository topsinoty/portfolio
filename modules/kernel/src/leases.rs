use crate::epoch::Lease;
use crate::{Caller, Epoch, Id, Outcome, Reason, reject};

/// The one shared, counted resource. Every other resource is exclusive (R02).
pub const MEMORY: &str = "memory";

impl Epoch {
    /// R01 and R02: allocate all of it within the process limit and total capacity, or change nothing.
    pub fn reserve(
        &mut self,
        caller: &Caller,
        process: &str,
        resource: &str,
        amount: u64,
    ) -> Outcome<Id> {
        let own = matches!(caller, Caller::Process(id) if id == process);
        if !own && !matches!(caller, Caller::Controller | Caller::Loader) {
            return reject(Reason::Denied);
        }
        let Some(holder) = self.processes.get(process) else {
            return reject(Reason::Missing);
        };
        if holder.end.is_some() {
            return reject(Reason::Closed);
        }
        if amount == 0 || self.leases.len() as u64 >= self.capacity.leases {
            return reject(if amount == 0 {
                Reason::Invalid
            } else {
                Reason::Exhausted
            });
        }
        if resource == MEMORY {
            let held: u64 = self
                .leases
                .values()
                .filter(|lease| lease.process == process && lease.resource == MEMORY)
                .map(|lease| lease.amount)
                .sum();
            if held.saturating_add(amount) > holder.limits.memory_bytes
                || self.reserved(MEMORY).saturating_add(amount) > self.capacity.memory_bytes
            {
                return reject(Reason::Exhausted);
            }
        } else if amount != 1 {
            return reject(Reason::Invalid);
        } else if self.reserved(resource) > 0 {
            return reject(Reason::Busy);
        }
        let id = self.fresh("lease");
        self.leases.insert(
            id.clone(),
            Lease {
                process: process.to_owned(),
                resource: resource.to_owned(),
                amount,
            },
        );
        Ok(id)
    }

    /// R02: a lease is released once. A second release is CLOSED.
    pub fn release_lease(&mut self, caller: &Caller, lease: &str) -> Outcome<()> {
        let Some(found) = self.leases.get(lease) else {
            return reject(Reason::Closed);
        };
        let own = matches!(caller, Caller::Process(id) if *id == found.process);
        if !own && !matches!(caller, Caller::Controller | Caller::Loader) {
            return reject(Reason::Denied);
        }
        self.leases.remove(lease);
        Ok(())
    }
}
