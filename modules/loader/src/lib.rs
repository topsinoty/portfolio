mod artifact;
mod invocation;
mod manifest;
mod replace;
mod resolve;
mod supervise;

use std::collections::{BTreeMap, BTreeSet};

use os_contracts::os::types::types::Manifest;
use os_kernel::{Contract, Id, Outcome, Reason, reject};

pub use artifact::{BUNDLE, MANIFEST, pack, pin};
pub use invocation::PROGRAM;
pub use replace::Replacement;
pub use resolve::Instance;

/// One contract release the deployment trusts, with the name its image uses for it (C04).
#[derive(Clone, Debug)]
pub struct Release {
    pub contract: Contract,
    pub interface: String,
}

pub struct Stage {
    pub manifest: Manifest,
    pub image: Vec<u8>,
}

/// The loader: trusted releases, approved needs, staged modules and live instances.
pub struct Loader {
    pub profile: Id,
    pub catalog: Vec<Release>,
    /// Role, target and action: a need is granted only to the module bound to the role.
    pub approved: BTreeSet<(Id, Id, Id)>,
    /// Facility service and a role service policy allows to use it.
    pub facilities: BTreeSet<(Id, Id)>,
    pub choices: BTreeMap<(Id, Id, Id), Id>,
    pub max_artifact: usize,
    pub staged: BTreeMap<Id, Stage>,
    pub instances: BTreeMap<Id, Instance>,
    /// Successors built by Replace and not yet cut over (L08).
    pub replacing: Vec<Replacement>,
    /// Processes of replaced providers, draining their admitted calls (L09).
    pub retired: BTreeSet<Id>,
    /// S05: each call to a per-call provider and the process built for it alone.
    pub invocations: BTreeMap<Id, Id>,
    pub next: u64,
}

fn key(contract: &Contract) -> (Id, Id, Id) {
    (
        contract.service.clone(),
        contract.version.clone(),
        contract.pin.clone(),
    )
}

impl Loader {
    fn release(&self, contract: &Contract) -> Outcome<&Release> {
        self.catalog
            .iter()
            .find(|release| key(&release.contract) == key(contract))
            .map_or_else(|| reject(Reason::Invalid), Ok)
    }

    /// M01, M02, C03, C04: verify every part of the artifact without keeping or running anything (L01).
    pub fn inspect(&self, artifact: &[u8]) -> Outcome<(Id, Manifest, Vec<u8>)> {
        let parts = artifact::split(artifact, self.max_artifact)?;
        let manifest = manifest::parse(&parts.manifest)?;
        if manifest.profile != self.profile {
            return reject(Reason::Unsupported);
        }
        if manifest.image_pin != pin(&parts.image) {
            return reject(Reason::Invalid);
        }
        let referenced: BTreeSet<(Id, Id, Id)> = manifest
            .imports
            .iter()
            .map(|import| key(&import.contract))
            .chain(manifest.exports.iter().map(key))
            .collect();
        let bundled: Vec<Id> = parts.bundles.iter().map(|bundle| pin(bundle)).collect();
        let pins: BTreeSet<&Id> = referenced.iter().map(|(_, _, pin)| pin).collect();
        if bundled.len() != referenced.len() || bundled.iter().collect::<BTreeSet<_>>() != pins {
            return reject(Reason::Invalid);
        }
        let imports = manifest
            .imports
            .iter()
            .map(|import| {
                self.release(&import.contract)
                    .map(|release| release.interface.clone())
            })
            .collect::<Outcome<BTreeSet<_>>>()?;
        if manifest.imports.iter().any(|import| {
            self.release(&import.contract)
                .is_ok_and(|release| release.interface != import.alias)
        }) {
            return reject(Reason::Invalid);
        }
        let exports = manifest
            .exports
            .iter()
            .map(|export| {
                self.release(export)
                    .map(|release| release.interface.clone())
            })
            .collect::<Outcome<BTreeSet<_>>>()?;
        if imports != parts.imports || exports != parts.exports {
            return reject(Reason::Invalid);
        }
        Ok((pin(&parts.manifest), manifest, parts.image))
    }

    /// L01: stage verified bytes once per identity.
    pub fn load(&mut self, artifact: &[u8]) -> Outcome<Id> {
        let (module, manifest, image) = self.inspect(artifact)?;
        self.staged
            .entry(module.clone())
            .or_insert(Stage { manifest, image });
        Ok(module)
    }

    /// L07: release inactive staged bytes only.
    pub fn unload(&mut self, module: &str) -> Outcome<()> {
        if !self.staged.contains_key(module) {
            return reject(Reason::Missing);
        }
        if self
            .instances
            .values()
            .any(|instance| instance.module == module)
        {
            return reject(Reason::Busy);
        }
        self.staged.remove(module);
        Ok(())
    }

    pub fn locate(&self, instance: &str) -> Outcome<Id> {
        self.instances.get(instance).map_or_else(
            || reject(Reason::Missing),
            |found| Ok(found.process.clone()),
        )
    }

    fn fresh(&mut self, epoch: &str) -> Id {
        self.next += 1;
        format!("{epoch}:instance:{}", self.next)
    }
}
