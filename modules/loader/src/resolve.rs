use std::collections::BTreeSet;

use os_contracts::os::types::types::Right;
use os_kernel::{
    Caller, Contract, Epoch, Id, LOCAL, Limits, Outcome, Platform, Reason, Staged, State, local,
    reject,
};

use crate::{Loader, key};

#[derive(Clone, Debug)]
pub struct Instance {
    pub module: Id,
    pub process: Id,
    pub exports: Vec<Contract>,
    pub providers: Vec<Id>,
}

impl Loader {
    fn published(&self, role: &Contract) -> Option<Id> {
        self.instances
            .iter()
            .find(|(_, instance)| {
                instance
                    .exports
                    .iter()
                    .any(|export| key(export) == key(role))
            })
            .map(|(id, _)| id.clone())
    }

    /// L02: a live provider, else the explicit choice, else the sole staged candidate.
    fn candidate(&self, role: &Contract) -> Outcome<Id> {
        if let Some(chosen) = self.choices.get(&key(role)) {
            return if self.staged.get(chosen).is_some_and(|stage| {
                stage
                    .manifest
                    .exports
                    .iter()
                    .any(|export| key(export) == key(role))
            }) {
                Ok(chosen.clone())
            } else {
                reject(Reason::Missing)
            };
        }
        let matching: Vec<&Id> = self
            .staged
            .iter()
            .filter(|(_, stage)| {
                stage
                    .manifest
                    .exports
                    .iter()
                    .any(|export| key(export) == key(role))
            })
            .map(|(id, _)| id)
            .collect();
        match matching.as_slice() {
            [] => reject(Reason::Missing),
            [only] => Ok((*only).clone()),
            _ => reject(Reason::Conflict),
        }
    }

    pub fn require(
        &mut self,
        role: &Contract,
        epoch: &mut Epoch,
        platform: &mut dyn Platform,
    ) -> Outcome<Id> {
        if let Some(live) = self.published(role) {
            return Ok(live);
        }
        let module = self.candidate(role)?;
        self.activate(&module, epoch, platform)
    }

    /// L04 to L06: resolve mandatory imports first, then spawn, grant, link and resume, or undo all of it.
    pub fn activate(
        &mut self,
        module: &str,
        epoch: &mut Epoch,
        platform: &mut dyn Platform,
    ) -> Outcome<Id> {
        self.activate_within(module, &mut BTreeSet::new(), epoch, platform)
    }

    fn activate_within(
        &mut self,
        module: &str,
        path: &mut BTreeSet<Id>,
        epoch: &mut Epoch,
        platform: &mut dyn Platform,
    ) -> Outcome<Id> {
        if let Some((id, _)) = self
            .instances
            .iter()
            .find(|(_, instance)| instance.module == module)
        {
            return Ok(id.clone());
        }
        if !path.insert(module.to_owned()) {
            return reject(Reason::Conflict);
        }
        let Some(stage) = self.staged.get(module) else {
            return reject(Reason::Missing);
        };
        let manifest = stage.manifest.clone();
        if manifest.needs.iter().any(|need| {
            !self
                .approved
                .contains(&(need.target.clone(), need.action.clone()))
        }) {
            return reject(Reason::Denied);
        }
        let mut providers = Vec::new();
        for import in &manifest.imports {
            let found = match local(&import.contract.service)
                .map(str::to_owned)
                .or_else(|| self.published(&import.contract))
            {
                Some(live) => Some(live),
                None => match self.candidate(&import.contract) {
                    Ok(candidate) => Some(self.activate_within(&candidate, path, epoch, platform)?),
                    Err(_) if import.optional => None,
                    Err(error) => return Err(error),
                },
            };
            providers.push(
                found.map(|provider| (import.alias.clone(), import.contract.clone(), provider)),
            );
        }
        path.remove(module);
        let ceiling = |own: u64, limit: u64| own.min(limit);
        let profile = epoch.capacity.limits;
        let limits = Limits {
            memory_bytes: ceiling(manifest.limits.memory_bytes, profile.memory_bytes),
            threads: ceiling(manifest.limits.threads, profile.threads),
            outstanding_calls: ceiling(
                manifest.limits.outstanding_calls,
                profile.outstanding_calls,
            ),
        };
        let image = self
            .staged
            .get(module)
            .map(|stage| stage.image.clone())
            .unwrap_or_default();
        let process = epoch.spawn(
            &Caller::Loader,
            &Staged {
                module,
                profile: &self.profile,
                image: &image,
                limits,
            },
            platform,
        )?;
        let wired = (|| {
            for need in &manifest.needs {
                epoch.grant(
                    &Caller::Loader,
                    Right {
                        subject: process.clone(),
                        target: need.target.clone(),
                        action: need.action.clone(),
                    },
                )?;
            }
            for (alias, contract, provider) in providers.iter().flatten() {
                let target = if LOCAL.contains(&provider.as_str()) {
                    provider.clone()
                } else {
                    self.locate(provider)?
                };
                epoch.link(&Caller::Loader, &process, &target, alias, contract.clone())?;
            }
            epoch.resume(&Caller::Loader, &process)
        })();
        if let Err(error) = wired {
            epoch.kill(&Caller::Loader, &process, platform)?;
            return Err(error);
        }
        let id = self.fresh(&epoch.id);
        let providers = providers
            .into_iter()
            .flatten()
            .map(|(_, _, provider)| provider)
            .filter(|provider| !LOCAL.contains(&provider.as_str()))
            .collect();
        self.instances.insert(
            id.clone(),
            Instance {
                module: module.to_owned(),
                process,
                exports: manifest.exports,
                providers,
            },
        );
        Ok(id)
    }

    /// Readiness: the initial thread instantiated the image and now serves (profile, execution).
    pub fn ready(&self, instance: &str, epoch: &Epoch) -> bool {
        self.instances
            .get(instance)
            .and_then(|found| epoch.processes.get(&found.process))
            .and_then(|process| process.threads.first())
            .and_then(|thread| epoch.threads.get(thread))
            .is_some_and(|thread| thread.state == State::Waiting)
    }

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
