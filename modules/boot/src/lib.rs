pub mod config;
mod image;
mod observe;
mod serve;

use std::collections::BTreeSet;

use os_contracts::os::types::types::{Contract, Plan};
use os_kernel::{Caller, Id, Kernel, Outcome, Platform, Reason, Turn, reject};
use os_loader::Loader;

pub use config::Profile;
pub use os_contracts::LAST_TICK;

/// The boot controller: the deployment's trusted image of kernel and loader (B01–B07).
pub struct Controller {
    pub profile: Profile,
    pub policy: config::Policy,
    pub kernel: Kernel,
    pub loader: Loader,
    pub epoch: Option<Id>,
    /// The plan's DisplayManager role for the live epoch, the only target of Deliver.
    pub desktop: Option<Contract>,
    /// The plan's Supervisor role for the live epoch, asked to investigate on each platform Run (S09).
    pub supervisor: Option<Contract>,
    /// The plan's Journal role for the live epoch, and the faulted program invocations it has not yet been told of (D05).
    pub journal: Option<Contract>,
    pub faults: Vec<Id>,
    pub started: Vec<Id>,
    pub quarantined: bool,
    pub attempts: u64,
    /// Lifecycle observations the journal did not accept and investigations the supervisor did not finish. Neither decides whether the system runs.
    pub missed: u64,
}

impl Controller {
    /// The controller built from the image's own trusted inputs. A bad input fails closed (F06).
    pub fn new(profile: &str, policy: &str, catalog: &str) -> Outcome<Self> {
        let profile = config::profile(profile)?;
        let loader = Loader {
            profile: profile.id.clone(),
            catalog: config::catalog(catalog)?,
            approved: BTreeSet::new(),
            facilities: Default::default(),
            choices: Default::default(),
            max_artifact: profile.max_artifact,
            staged: Default::default(),
            instances: Default::default(),
            replacing: Vec::new(),
            retired: Default::default(),
            invocations: Default::default(),
            next: 0,
        };
        Ok(Self {
            profile,
            policy: config::policy(policy)?,
            kernel: Kernel::default(),
            loader,
            epoch: None,
            desktop: None,
            supervisor: None,
            journal: None,
            faults: Vec::new(),
            started: Vec::new(),
            quarantined: false,
            attempts: 0,
            missed: 0,
        })
    }

    /// B02: probe and validate before anything is dispatched.
    fn validate(&self, plan: &Plan, platform: &mut dyn Platform) -> Outcome<()> {
        let (profiles, facilities, bounds) = platform.probe()?;
        if self
            .policy
            .facilities
            .iter()
            .any(|(facility, _)| !facilities.contains(facility))
        {
            return reject(Reason::Unsupported);
        }
        if plan.profile != self.profile.id || !profiles.contains(&plan.profile) {
            return reject(Reason::Unsupported);
        }
        let capacity = &self.profile.capacity;
        if bounds.ticks_per_second != self.profile.ticks_per_second
            || bounds.interrupt_ticks > capacity.budget
            || bounds.transition_ticks > self.profile.transition_ticks
            || bounds.max_payload_bytes < capacity.max_payload_bytes
            || bounds.limits.memory_bytes < capacity.limits.memory_bytes
            || bounds.limits.threads < capacity.limits.threads
            || bounds.limits.outstanding_calls < capacity.limits.outstanding_calls
        {
            return reject(Reason::Unsupported);
        }
        if plan.policy != self.policy.id {
            return reject(Reason::Invalid);
        }
        let roles: BTreeSet<_> = plan
            .choices
            .iter()
            .map(|choice| (&choice.role.service, &choice.role.version, &choice.role.pin))
            .collect();
        if roles.len() != plan.choices.len() {
            return reject(Reason::Conflict);
        }
        Ok(())
    }

    /// B01 to B05: a fresh epoch that is operational only once every required role has one ready provider.
    pub fn start(&mut self, plan: &Plan, platform: &mut dyn Platform) -> Outcome<Id> {
        if self.epoch.is_some() {
            return reject(Reason::Conflict);
        }
        if self.quarantined {
            return reject(Reason::Denied);
        }
        self.validate(plan, platform)?;
        self.attempts += 1;
        let epoch = format!("epoch-{}-{}", platform.now()?, self.attempts);
        self.kernel.initialize(
            &Caller::Controller,
            &epoch,
            &plan.policy,
            self.profile.capacity.clone(),
        )?;
        self.epoch = Some(epoch.clone());
        self.desktop = observe::role(plan, observe::DISPLAY_MANAGER);
        self.supervisor = observe::role(plan, observe::SUPERVISOR);
        self.journal = observe::role(plan, observe::JOURNAL);
        self.loader.approved = self.policy.approved.clone();
        self.loader.facilities = self.policy.facilities.clone();
        if let Err(error) = self
            .bring_up(plan, platform)
            .and_then(|()| self.open_desktop(plan, platform))
        {
            self.unwind(platform);
            return Err(error);
        }
        if self
            .observe(
                plan,
                "boot",
                &format!("epoch {epoch} operational"),
                platform,
            )
            .is_err()
        {
            self.missed += 1;
        }
        Ok(epoch)
    }

    fn bring_up(&mut self, plan: &Plan, platform: &mut dyn Platform) -> Outcome<()> {
        let mut seeds = Vec::new();
        for seed in &plan.seeds {
            seeds.push(self.loader.load(seed)?);
        }
        for choice in &plan.choices {
            let supplies = self
                .loader
                .staged
                .get(&choice.artifact)
                .is_some_and(|stage| stage.manifest.exports.contains(&choice.role));
            if !supplies {
                return reject(Reason::Invalid);
            }
            self.loader.choices.insert(
                (
                    choice.role.service.clone(),
                    choice.role.version.clone(),
                    choice.role.pin.clone(),
                ),
                choice.artifact.clone(),
            );
        }
        for role in &plan.roles {
            let epoch = self.kernel.epoch()?;
            let instance = self.loader.require(role, epoch, platform)?;
            self.started.push(instance);
        }
        let deadline = platform
            .now()?
            .saturating_add(self.profile.transition_ticks);
        while !self.started.iter().all(|instance| {
            self.kernel
                .epoch()
                .is_ok_and(|epoch| self.loader.ready(instance, epoch))
        }) {
            if platform.now()? >= deadline {
                return reject(Reason::Timeout);
            }
            self.run(self.profile.capacity.budget, platform)?;
        }
        Ok(())
    }

    /// B06: stop new instances in reverse order and end the attempt. Unconfirmed cleanup quarantines.
    fn unwind(&mut self, platform: &mut dyn Platform) {
        let instances: Vec<Id> = self.loader.instances.keys().cloned().collect();
        for instance in instances.iter().rev() {
            if let Ok(epoch) = self.kernel.epoch() {
                self.quarantined |= self.loader.deactivate(instance, epoch, platform).is_err();
            }
        }
        self.desktop = None;
        self.supervisor = None;
        self.journal = None;
        self.faults.clear();
        if let Some(epoch) = self.epoch.take() {
            self.quarantined |= self
                .kernel
                .halt(&Caller::Controller, &epoch, platform)
                .is_err();
        }
        self.started.clear();
    }

    /// B07: consumers before providers, then the kernel last.
    pub fn shutdown(&mut self, epoch: &str, platform: &mut dyn Platform) -> Outcome<()> {
        if self.epoch.as_deref() != Some(epoch) {
            return reject(Reason::Closed);
        }
        self.unwind(platform);
        if self.quarantined {
            reject(Reason::Busy)
        } else {
            Ok(())
        }
    }

    /// Kernel.Run: dispatch until nothing is READY or the budget is spent, answering local calls as they trap.
    pub fn run(&mut self, budget: u64, platform: &mut dyn Platform) -> Outcome<bool> {
        let deadline = platform.now()?.saturating_add(budget);
        loop {
            let turn = self.kernel.epoch()?.turn(platform)?;
            match turn {
                Turn::Idle => return Ok(false),
                Turn::Local(delivery) => self.serve(delivery, platform)?,
                Turn::Ran => {}
            }
            self.settle(platform)?;
            if platform.now()? >= deadline {
                return Ok(!self.kernel.epoch()?.ready.is_empty());
            }
        }
    }
}
