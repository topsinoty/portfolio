use os_kernel::{Caller, Epoch, Outcome};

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
}
