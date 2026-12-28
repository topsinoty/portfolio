use std::collections::BTreeSet;

use os_contracts::Outcome as Ending;
use os_kernel::{Caller, Epoch, Id, Outcome, Platform, Reason, reject};

use crate::{Instance, Loader, key, supervise::serving};

/// A successor built but not yet published, and who waits for the cutover.
pub struct Replacement {
    pub old: Id,
    pub candidate: Instance,
    pub waiter: Option<Id>,
    pub deadline: u64,
    pub choices: Vec<((Id, Id, Id), Option<Id>)>,
}

impl Loader {
    /// L08: build a successor with equivalent exports privately, under the rights of the roles it now fills. The
    /// cutover happens in `settle` once it is ready. The previous provider serves until then.
    pub fn replace(
        &mut self,
        instance: &str,
        artifact: &[u8],
        (waiter, deadline): (Option<Id>, u64),
        epoch: &mut Epoch,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let Some(old) = self.instances.get(instance).cloned() else {
            return reject(Reason::Missing);
        };
        let exclusive = epoch
            .leases
            .values()
            .any(|lease| lease.process == old.process && lease.resource != "memory");
        if exclusive || self.replacing.iter().any(|found| found.old == instance) {
            return reject(Reason::Busy);
        }
        let module = self.load(artifact)?;
        let exports: BTreeSet<_> = self
            .staged
            .get(&module)
            .map(|stage| stage.manifest.exports.iter().map(key).collect())
            .unwrap_or_default();
        if exports != old.exports.iter().map(key).collect() {
            return reject(Reason::Invalid);
        }
        let choices: Vec<_> = exports
            .iter()
            .map(|role| {
                (
                    role.clone(),
                    self.choices.insert(role.clone(), module.clone()),
                )
            })
            .collect();
        match self.build(&module, &mut BTreeSet::new(), epoch, platform) {
            Ok(candidate) => {
                self.replacing.push(Replacement {
                    old: instance.to_owned(),
                    candidate,
                    waiter,
                    deadline,
                    choices,
                });
                Ok(())
            }
            Err(error) => {
                self.restore(choices);
                Err(error)
            }
        }
    }

    fn restore(&mut self, choices: Vec<((Id, Id, Id), Option<Id>)>) {
        for (role, previous) in choices {
            match previous {
                Some(chosen) => self.choices.insert(role, chosen),
                None => self.choices.remove(&role),
            };
        }
    }

    /// L08, L09: publish each ready successor and move its routes at one boundary, or drop a failed or late one and
    /// keep the previous provider. A retired provider stops once no admitted call names it. Each result goes to its
    /// waiter.
    pub fn settle(
        &mut self,
        now: u64,
        epoch: &mut Epoch,
        platform: &mut dyn Platform,
    ) -> Outcome<Vec<(Option<Id>, Outcome<Id>)>> {
        let mut settled = Vec::new();
        for pending in std::mem::take(&mut self.replacing) {
            let process = pending.candidate.process.clone();
            let ended = epoch
                .processes
                .get(&process)
                .is_none_or(|found| found.end.is_some());
            let result = if ended {
                Err(os_contracts::interrupted(Ending::Failed))
            } else if serving(&process, epoch) {
                self.cut_over(&pending.old, pending.candidate, epoch)
            } else if now > pending.deadline {
                epoch.kill(&Caller::Loader, &process, platform)?;
                Err(os_contracts::rejected(Reason::Timeout))
            } else {
                self.replacing.push(pending);
                continue;
            };
            if result.is_err() {
                self.restore(pending.choices);
            }
            settled.push((pending.waiter, result));
        }
        let draining: Vec<Id> = self
            .retired
            .iter()
            .filter(|old| !epoch.calls.values().any(|call| &call.provider == *old))
            .cloned()
            .collect();
        for old in draining {
            self.retired.remove(&old);
            if epoch
                .processes
                .get(&old)
                .is_some_and(|found| found.end.is_none())
            {
                epoch.kill(&Caller::Loader, &old, platform)?;
            }
        }
        Ok(settled)
    }

    fn cut_over(&mut self, old: &str, candidate: Instance, epoch: &mut Epoch) -> Outcome<Id> {
        let Some(previous) = self.instances.remove(old) else {
            return reject(Reason::Missing);
        };
        epoch.retarget(&Caller::Loader, &previous.process, &candidate.process)?;
        let id = self.fresh(&epoch.id);
        for instance in self.instances.values_mut() {
            for provider in instance
                .providers
                .iter_mut()
                .chain(instance.required.iter_mut())
                .filter(|provider| *provider == old)
            {
                provider.clone_from(&id);
            }
        }
        self.instances.insert(id.clone(), candidate);
        self.retired.insert(previous.process);
        Ok(id)
    }
}
