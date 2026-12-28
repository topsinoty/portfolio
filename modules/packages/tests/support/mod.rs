use std::collections::{BTreeMap, BTreeSet};

use os_contracts::os::types::types::{Contract, Error, Id, Import, Limits, Manifest, Reason};
use os_contracts::rejected;
use os_packages::records::Host;

/// The loader and the storage facility as Packages sees them. Only the artifacts it was told about verify.
#[derive(Default)]
pub struct Fake {
    pub verified: BTreeMap<Vec<u8>, (Id, Manifest)>,
    pub stored: BTreeMap<Id, Vec<u8>>,
    pub staged: BTreeSet<Id>,
    pub live: BTreeMap<Id, Id>,
    pub calls: Vec<&'static str>,
    pub refuse_put: bool,
}

pub fn role(name: &str) -> Contract {
    Contract {
        service: format!("demo#{name}"),
        version: "1".into(),
        pin: format!("sha256:{name}"),
    }
}

impl Fake {
    /// A verifiable artifact exporting one role and importing others.
    pub fn artifact(&mut self, name: &str, imports: &[&str]) -> Vec<u8> {
        let bytes = format!("artifact {name} {imports:?}").into_bytes();
        let manifest = Manifest {
            name: name.into(),
            version: "1.0.0".into(),
            profile: "browser-component".into(),
            image_pin: format!("sha256:image-{name}"),
            imports: imports
                .iter()
                .map(|import| Import {
                    alias: (*import).into(),
                    contract: role(import),
                    optional: false,
                })
                .collect(),
            exports: vec![role(name)],
            needs: vec![],
            limits: Limits {
                memory_bytes: 1,
                threads: 1,
                outstanding_calls: 1,
            },
        };
        self.verified
            .insert(bytes.clone(), (format!("sha256:{name}"), manifest));
        bytes
    }

    /// Stop a module's live instance, as Deactivate would.
    pub fn stop(&mut self, module: &str) {
        self.live.retain(|_, live| live != module);
    }
}

impl Host for Fake {
    fn inspect(&mut self, artifact: &[u8]) -> Result<(Id, Manifest), Error> {
        self.calls.push("inspect");
        self.verified
            .get(artifact)
            .cloned()
            .ok_or_else(|| rejected(Reason::Invalid))
    }
    fn load(&mut self, artifact: &[u8]) -> Result<Id, Error> {
        self.calls.push("load");
        let (module, _) = self.inspect(artifact)?;
        self.staged.insert(module.clone());
        Ok(module)
    }
    fn activate(&mut self, module: &str) -> Result<Id, Error> {
        self.calls.push("activate");
        let Some((_, manifest)) = self.verified.values().find(|(id, _)| id == module) else {
            return Err(rejected(Reason::Missing));
        };
        let provided = |import: &Import| {
            self.live
                .values()
                .any(|live| *live == format!("sha256:{}", import.alias))
        };
        if !self.staged.contains(module) || !manifest.imports.iter().all(provided) {
            return Err(rejected(Reason::Missing));
        }
        let instance = format!("instance:{module}");
        self.live.insert(instance.clone(), module.to_owned());
        Ok(instance)
    }
    fn unload(&mut self, module: &str) -> Result<(), Error> {
        self.calls.push("unload");
        if self.live.values().any(|live| live == module) {
            return Err(rejected(Reason::Busy));
        }
        if self.staged.remove(module) {
            Ok(())
        } else {
            Err(rejected(Reason::Missing))
        }
    }
    fn get(&mut self, key: &str) -> Result<Option<Vec<u8>>, Error> {
        self.calls.push("get");
        Ok(self.stored.get(key).cloned())
    }
    fn put(&mut self, data: &[u8], key: &str) -> Result<(), Error> {
        self.calls.push("put");
        if self.refuse_put {
            return Err(rejected(Reason::Exhausted));
        }
        self.stored.insert(key.to_owned(), data.to_vec());
        Ok(())
    }
}
