use crate::epoch::Link;
use crate::{Caller, Contract, Epoch, Id, Outcome, Platform, Reason, Right, reject};

const KERNEL: &str = "os.kernel#Kernel";

impl Epoch {
    pub fn holds(&self, subject: &str, target: &str, action: &str) -> bool {
        self.grants.values().any(|right| {
            right.subject == subject && right.target == target && right.action == action
        })
    }

    /// I03: only the loader, the controller or a process delegated Grant may grant, never to itself and never kernel rights.
    pub fn grant(&mut self, caller: &Caller, right: Right) -> Outcome<Id> {
        let allowed = match caller {
            Caller::Controller | Caller::Loader => true,
            Caller::Process(id) => {
                *id != right.subject && right.target != KERNEL && self.holds(id, KERNEL, "Grant")
            }
        };
        if !allowed {
            return reject(Reason::Denied);
        }
        if right.subject.is_empty() || right.target.is_empty() || right.action.is_empty() {
            return reject(Reason::Invalid);
        }
        let Some(subject) = self
            .processes
            .get(&right.subject)
            .filter(|process| process.end.is_none())
        else {
            return reject(Reason::Missing);
        };
        if !subject
            .needs
            .contains(&(right.target.clone(), right.action.clone()))
        {
            return reject(Reason::Denied);
        }
        let id = self.fresh("grant");
        self.grants.insert(id.clone(), right);
        Ok(id)
    }

    /// I05: close every link that relies on the grant before returning.
    pub fn revoke(
        &mut self,
        caller: &Caller,
        grant: &str,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let decider = match caller {
            Caller::Controller | Caller::Loader => None,
            Caller::Process(id) if self.holds(id, KERNEL, "Grant") => Some(id),
            Caller::Process(_) => return reject(Reason::Denied),
        };
        let Some(right) = self.grants.get(grant) else {
            return reject(Reason::Missing);
        };
        let allowed = decider.is_none_or(|id| *id != right.subject);
        if !allowed {
            return reject(Reason::Denied);
        }
        let Some(right) = self.grants.remove(grant) else {
            return reject(Reason::Missing);
        };
        let covered = |epoch: &Self| {
            epoch
                .grants
                .values()
                .any(|other| other.subject == right.subject && other.target == right.target)
        };
        if covered(self) {
            return Ok(());
        }
        let dependent: Vec<(Id, Id)> = self
            .links
            .iter()
            .filter(|((consumer, _), link)| {
                *consumer == right.subject && link.contract.service == right.target
            })
            .map(|(key, _)| key.clone())
            .collect();
        for (consumer, alias) in dependent {
            self.close_link(&consumer, &alias, platform)?;
        }
        Ok(())
    }

    /// Q01: a link carries one consumer alias to one provider of the exact triple, under a live grant.
    pub fn link(
        &mut self,
        caller: &Caller,
        consumer: &str,
        provider: &str,
        alias: &str,
        contract: Contract,
    ) -> Outcome<()> {
        if !matches!(caller, Caller::Controller | Caller::Loader) {
            return reject(Reason::Denied);
        }
        let live = |id: &str| {
            self.processes
                .get(id)
                .is_some_and(|process| process.end.is_none())
        };
        if !live(consumer) || !(live(provider) || crate::route::served(provider)) {
            return reject(Reason::Missing);
        }
        let key = (consumer.to_owned(), alias.to_owned());
        if self.links.contains_key(&key) {
            return reject(Reason::Conflict);
        }
        self.links.insert(
            key,
            Link {
                provider: provider.to_owned(),
                contract,
            },
        );
        Ok(())
    }

    /// Q01: close only this alias of this consumer. Outstanding calls resolve as Q06 requires.
    pub fn unlink(
        &mut self,
        caller: &Caller,
        consumer: &str,
        alias: &str,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        if !matches!(caller, Caller::Controller | Caller::Loader) {
            return reject(Reason::Denied);
        }
        if !self
            .links
            .contains_key(&(consumer.to_owned(), alias.to_owned()))
        {
            return reject(Reason::Missing);
        }
        self.close_link(consumer, alias, platform)
    }

    pub fn close_process_links(
        &mut self,
        process: &str,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let keys: Vec<(Id, Id)> = self
            .links
            .iter()
            .filter(|((consumer, _), link)| consumer == process || link.provider == process)
            .map(|(key, _)| key.clone())
            .collect();
        for (consumer, alias) in keys {
            self.close_link(&consumer, &alias, platform)?;
        }
        self.fail_calls_to(process, platform)
    }

    /// L08, L09: move every route to one provider onto its successor at once. Calls already admitted keep the
    /// provider they were admitted to and drain there.
    pub fn retarget(&mut self, caller: &Caller, from: &str, to: &str) -> Outcome<()> {
        if !matches!(caller, Caller::Controller | Caller::Loader) {
            return reject(Reason::Denied);
        }
        if !self
            .processes
            .get(to)
            .is_some_and(|process| process.end.is_none())
        {
            return reject(Reason::Missing);
        }
        for link in self.links.values_mut().filter(|link| link.provider == from) {
            link.provider = to.to_owned();
        }
        Ok(())
    }
}
