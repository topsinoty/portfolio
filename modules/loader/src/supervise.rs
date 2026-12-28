use os_kernel::{Caller, Epoch, Outcome, Platform, Reason, State, reject};

use crate::Loader;

impl Loader {
    /// L10: withdraw every instance whose process ended, and suspend each live instance a mandatory import of which
    /// was bound to one. An optional import's loss suspends nothing: its calls already fail with CLOSED.
    pub fn sweep(&mut self, epoch: &mut Epoch) -> Outcome<()> {
        let ended: Vec<String> = self
            .instances
            .iter()
            .filter(|(_, instance)| {
                epoch
                    .processes
                    .get(&instance.process)
                    .is_none_or(|process| process.end.is_some())
            })
            .map(|(id, _)| id.clone())
            .collect();
        if ended.is_empty() {
            return Ok(());
        }
        for id in &ended {
            self.instances.remove(id);
        }
        let dependent: Vec<String> = self
            .instances
            .values()
            .filter(|instance| {
                instance
                    .required
                    .iter()
                    .any(|provider| ended.contains(provider))
            })
            .map(|instance| instance.process.clone())
            .collect();
        for process in dependent {
            epoch.suspend(&Caller::Loader, &process)?;
        }
        Ok(())
    }

    /// Readiness: the initial thread instantiated the image and now serves (profile, execution).
    pub fn ready(&self, instance: &str, epoch: &Epoch) -> bool {
        self.instances
            .get(instance)
            .is_some_and(|found| serving(&found.process, epoch))
    }
}

pub fn serving(process: &str, epoch: &Epoch) -> bool {
    epoch
        .processes
        .get(process)
        .and_then(|process| process.threads.first())
        .and_then(|thread| epoch.threads.get(thread))
        .is_some_and(|thread| thread.state == State::Waiting)
}

impl Loader {
    /// L07: a provider a live consumer requires is BUSY. Otherwise stop it and withdraw its exports.
    pub fn deactivate(
        &mut self,
        instance: &str,
        epoch: &mut Epoch,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let Some(found) = self.instances.get(instance) else {
            return reject(Reason::Missing);
        };
        if self
            .instances
            .values()
            .any(|other| other.providers.iter().any(|provider| provider == instance))
        {
            return reject(Reason::Busy);
        }
        let process = found.process.clone();
        self.instances.remove(instance);
        epoch.kill(&Caller::Loader, &process, platform)
    }
}
