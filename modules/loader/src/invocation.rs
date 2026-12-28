use std::collections::BTreeSet;

use os_kernel::{Caller, End, Epoch, Id, Outcome, Platform};

use crate::Loader;

/// S05: the command role whose every invocation runs in a process of its own.
pub const PROGRAM: &str = "os.program#Program";

impl Loader {
    /// Build a fresh process from the template's module for each waiting call, and stop each one whose call ended.
    /// Returns the module of each ended invocation whose process faulted (D05).
    pub fn invoke(&mut self, epoch: &mut Epoch, platform: &mut dyn Platform) -> Outcome<Vec<Id>> {
        let mut faulted = Vec::new();
        let ended: Vec<(String, String)> = self
            .invocations
            .iter()
            .filter(|(call, _)| !epoch.calls.contains_key(*call))
            .map(|(call, process)| (call.clone(), process.clone()))
            .collect();
        for (call, process) in ended {
            self.invocations.remove(&call);
            match epoch.processes.get(&process) {
                Some(found) if found.end.is_none() => {
                    epoch.kill(&Caller::Loader, &process, platform)?
                }
                Some(found) if matches!(found.end, Some((End::Faulted, _))) => {
                    faulted.push(found.module.clone());
                }
                _ => {}
            }
        }
        for (call, template) in epoch.unbound() {
            let module = self
                .instances
                .values()
                .find(|instance| instance.process == template)
                .map(|instance| instance.module.clone());
            let built = match module {
                Some(module) => self.build(&module, &mut BTreeSet::new(), epoch, platform),
                None => os_kernel::reject(os_kernel::Reason::Closed),
            };
            let process = match built {
                Ok(instance) => instance.process,
                Err(error) => {
                    epoch.refuse(&call, &error, platform)?;
                    continue;
                }
            };
            match epoch.bind(&Caller::Loader, &call, &process, platform) {
                Ok(()) => {
                    self.invocations.insert(call, process);
                }
                Err(error) => {
                    epoch.kill(&Caller::Loader, &process, platform)?;
                    epoch.refuse(&call, &error, platform)?;
                }
            }
        }
        Ok(faulted)
    }
}
