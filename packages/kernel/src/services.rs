use crate::model::{Grants, Task};
use crate::{DENIED, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use tsify::Tsify;

#[derive(Clone, Copy, PartialEq, Deserialize, Serialize, Tsify, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Access {
    Open,
    System,
    Declared,
    Ask,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct Provider {
    pub name: String,
    pub version: String,
    pub provider: String,
    pub access: Access,
    #[serde(default)]
    pub exclusive: bool,
    #[serde(default)]
    pub device: Option<String>,
}

impl Provider {
    pub fn check_owner(&self, owner: &Task) -> Result<()> {
        let prefix = self.name.split('@').next().unwrap_or_default();
        if !prefix.contains('.')
            || prefix != owner.info.package
            || !matches!(self.access, Access::Open | Access::Declared)
            || self.device.is_some()
        {
            return Err(DENIED);
        }
        Ok(())
    }

    pub fn permits(&self, grants: &Grants) -> bool {
        let declared = grants
            .uses
            .as_ref()
            .is_some_and(|names| names.contains(&self.name));
        match self.access {
            Access::Open => true,
            Access::Declared | Access::Ask => declared,
            Access::System => grants.system && declared,
        }
    }
}

#[derive(Debug, Serialize, Deserialize, Tsify)]
pub struct InterfaceState {
    pub name: String,
    pub version: String,
    pub provider: String,
    pub access: Access,
    pub pids: Vec<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device: Option<String>,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct Service {
    pub provider: Provider,
    pub owner: u32,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub enum Status {
    Asking,
    Opening,
    Active,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct Lease {
    pub name: String,
    pub pid: u32,
    pub status: Status,
}

#[derive(Clone, Default, Serialize, Deserialize, Tsify)]
#[tsify(hashmap_as_object)]
pub struct Services {
    pub registry: BTreeMap<String, Service>,
    pub leases: BTreeMap<u32, Lease>,
    pub denied: BTreeSet<(String, String)>,
    pub last_id: u32,
}

impl Services {
    pub fn lookup(&self, name: &str) -> Result<&Provider> {
        if let Some(service) = self.registry.get(name) {
            return Ok(&service.provider);
        }
        let id = name.split('@').next();
        if self.registry.keys().any(|key| key.split('@').next() == id) {
            Err("INCOMPATIBLE")
        } else {
            Err("NOT_FOUND")
        }
    }

    pub fn snapshot(&self) -> impl Iterator<Item = InterfaceState> {
        self.registry.values().map(|service| {
            let item = &service.provider;
            let ids = self
                .leases
                .values()
                .filter(|lease| lease.name == item.name && matches!(lease.status, Status::Active))
                .map(|lease| lease.pid)
                .collect::<BTreeSet<_>>();
            InterfaceState {
                name: item.name.clone(),
                version: item.version.clone(),
                provider: item.provider.clone(),
                access: item.access,
                pids: ids.into_iter().collect(),
                device: item.device.clone(),
            }
        })
    }

    pub fn reserve(
        &mut self,
        task: &Task,
        name: String,
        focused: bool,
        activated: bool,
    ) -> Result<(u32, bool)> {
        let provider = self.lookup(&name)?;
        if !provider.permits(&task.grants) {
            return Err(DENIED);
        }
        if provider.exclusive && self.leases.values().any(|lease| lease.name == name) {
            return Err("BUSY");
        }
        let ask = provider.access == Access::Ask;
        let status = if ask {
            if !focused
                || !activated
                || self
                    .denied
                    .contains(&(task.info.package.clone(), name.clone()))
            {
                return Err(DENIED);
            }
            Status::Asking
        } else {
            Status::Opening
        };
        self.last_id = self.last_id.checked_add(1).ok_or("HANDLE_LIMIT")?;
        self.leases.insert(
            self.last_id,
            Lease {
                pid: task.info.pid,
                name,
                status,
            },
        );
        Ok((self.last_id, ask))
    }
}

#[cfg(test)]
mod tests {
    use super::{Access, Provider};
    use crate::model::Grants;

    fn provider(access: Access) -> Provider {
        Provider {
            name: "session@1".into(),
            version: "1".into(),
            provider: "kernel".into(),
            access,
            exclusive: false,
            device: None,
        }
    }

    fn grants(system: bool, uses: Option<Vec<String>>) -> Grants {
        Grants {
            system,
            can_spawn: false,
            can_manage: false,
            can_chdir: false,
            read: vec![],
            write: vec![],
            uses,
        }
    }

    #[test]
    fn system_interfaces_need_a_declaration_even_from_system_programs() {
        let session = provider(Access::System);
        assert!(session.permits(&grants(true, Some(vec!["session@1".into()]))));
        assert!(!session.permits(&grants(true, None)));
        assert!(!session.permits(&grants(true, Some(vec!["window@1".into()]))));
        assert!(!session.permits(&grants(false, Some(vec!["session@1".into()]))));
        assert!(provider(Access::Open).permits(&grants(false, None)));
    }
}
