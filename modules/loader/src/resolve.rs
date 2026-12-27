use std::collections::BTreeSet;

use os_contracts::os::types::types::Right;
use os_kernel::{
    Caller, Contract, Epoch, Id, Limits, Outcome, PLATFORM, Platform, Reason, Staged, State, local,
    reject, served,
};

use crate::{Loader, key};

#[derive(Clone, Debug)]
pub struct Instance {
    pub module: Id,
    pub process: Id,
    pub exports: Vec<Contract>,
    pub providers: Vec<Id>,
    /// The providers a mandatory import is bound to: their death suspends this instance (L10).
    pub required: Vec<Id>,
}

impl Loader {
    /// Whether the loader binds this module to the role: the plan's choice, or the sole candidate.
    fn bound(&self, module: &str, role: &str) -> bool {
        self.catalog
            .iter()
            .filter(|release| release.contract.service == role)
            .any(|release| {
                self.candidate(&release.contract)
                    .is_ok_and(|chosen| chosen == module)
            })
    }

    /// S12: a facility is linked only for a module bound to a role policy names for it, never for one that merely
    /// exports it.
    fn facility(&self, service: &str, module: &str) -> Outcome<Option<Id>> {
        let mut roles = self
            .facilities
            .iter()
            .filter(|(facility, _)| facility == service)
            .peekable();
        if roles.peek().is_none() {
            return Ok(None);
        }
        if roles.any(|(_, role)| self.bound(module, role)) {
            Ok(Some(PLATFORM.to_owned()))
        } else {
            reject(Reason::Denied)
        }
    }

    /// I01: a need is granted at activation only if policy approves it for a role this module is bound to. Any other
    /// declared need waits for Authorization.
    fn approved(&self, module: &str, target: &str, action: &str) -> bool {
        self.approved.iter().any(|(role, approved, act)| {
            approved == target && act == action && self.bound(module, role)
        })
    }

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
        let mut providers = Vec::new();
        for import in &manifest.imports {
            let facility = self.facility(&import.contract.service, module)?;
            let found = match local(&import.contract.service)
                .map(str::to_owned)
                .or(facility)
                .or_else(|| self.published(&import.contract))
            {
                Some(live) => Some(live),
                None => match self.candidate(&import.contract) {
                    Ok(candidate) => Some(self.activate_within(&candidate, path, epoch, platform)?),
                    Err(_) if import.optional => None,
                    Err(error) => return Err(error),
                },
            };
            providers.push(found.map(|provider| {
                (
                    import.alias.clone(),
                    import.contract.clone(),
                    provider,
                    import.optional,
                )
            }));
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
        let declared: Vec<(Id, Id)> = manifest
            .needs
            .iter()
            .map(|need| (need.target.clone(), need.action.clone()))
            .collect();
        let process = epoch.spawn(
            &Caller::Loader,
            &Staged {
                module,
                profile: &self.profile,
                image: &image,
                limits,
                needs: &declared,
            },
            platform,
        )?;
        let wired = (|| {
            for need in manifest
                .needs
                .iter()
                .filter(|need| self.approved(module, &need.target, &need.action))
            {
                epoch.grant(
                    &Caller::Loader,
                    Right {
                        subject: process.clone(),
                        target: need.target.clone(),
                        action: need.action.clone(),
                    },
                )?;
            }
            for (alias, contract, provider, _) in providers.iter().flatten() {
                let target = if served(provider) {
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
        let bound: Vec<(Id, bool)> = providers
            .into_iter()
            .flatten()
            .filter(|(_, _, provider, _)| !served(provider))
            .map(|(_, _, provider, optional)| (provider, optional))
            .collect();
        let required = bound
            .iter()
            .filter(|(_, optional)| !optional)
            .map(|(provider, _)| provider.clone())
            .collect();
        let providers = bound.into_iter().map(|(provider, _)| provider).collect();
        self.instances.insert(
            id.clone(),
            Instance {
                module: module.to_owned(),
                process,
                exports: manifest.exports,
                providers,
                required,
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
