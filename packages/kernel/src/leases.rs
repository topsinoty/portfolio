use crate::services::{Provider, Service, Status};
use crate::{DENIED, Machine, Result};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
pub struct Revoked {
    pub names: Vec<String>,
    pub handles: Vec<u32>,
    pub active: Vec<u32>,
}

impl Machine {
    fn revoke(&mut self, names: Vec<String>, pid: Option<u32>) -> Revoked {
        for name in &names {
            self.services.registry.remove(name);
        }
        let mut handles = Vec::new();
        let mut active = Vec::new();
        self.services.leases.retain(|id, lease| {
            if Some(lease.pid) == pid || names.contains(&lease.name) {
                handles.push(*id);
                if matches!(lease.status, Status::Active) {
                    active.push(lease.pid);
                }
                return false;
            }
            true
        });
        Revoked {
            names,
            handles,
            active,
        }
    }
}

impl Machine {
    pub fn provide(&mut self, provider: Provider, owner: u32) -> Result<()> {
        self.available()?;
        if owner != 1 {
            provider.check_owner(self.processes.live(owner)?)?;
        }
        if self.services.registry.contains_key(&provider.name) {
            return Err("CONFLICT");
        }
        self.services
            .registry
            .insert(provider.name.clone(), Service { provider, owner });
        Ok(())
    }

    pub fn withdraw(&mut self, name: String) -> Revoked {
        self.revoke(vec![name], None)
    }

    pub fn release(&mut self, pid: u32) -> Revoked {
        let names = self
            .services
            .registry
            .iter()
            .filter(|(_, s)| s.owner == pid)
            .map(|(name, _)| name.clone())
            .collect();
        self.revoke(names, Some(pid))
    }

    pub fn reserve(
        &mut self,
        pid: u32,
        name: String,
        focused: bool,
        activated: bool,
    ) -> Result<(u32, bool)> {
        let task = self.processes.live(pid)?;
        self.services.reserve(task, name, focused, activated)
    }

    pub fn deny(&mut self, id: u32) {
        if let Some(lease) = self.services.leases.remove(&id)
            && let Ok(task) = self.processes.live(lease.pid)
        {
            self.services
                .denied
                .insert((task.info.package.clone(), lease.name));
        }
    }

    pub fn confirm(&mut self, id: u32, allowed: bool, focused: bool) -> Result<()> {
        let lease = self.services.leases.get_mut(&id).ok_or("CANCELLED")?;
        self.processes.live(lease.pid)?;
        if !matches!(lease.status, Status::Asking) {
            return Err(DENIED);
        }
        if !allowed {
            self.deny(id);
            return Err(DENIED);
        }
        if !focused {
            return Err(DENIED);
        }
        lease.status = Status::Opening;
        Ok(())
    }

    pub fn activate(&mut self, id: u32) -> Result<u32> {
        let lease = self.services.leases.get_mut(&id).ok_or("CANCELLED")?;
        self.processes.live(lease.pid)?;
        if !matches!(lease.status, Status::Opening) {
            return Err(DENIED);
        }
        lease.status = Status::Active;
        Ok(lease.pid)
    }

    pub fn valid(&self, id: u32) -> bool {
        self.services.leases.get(&id).is_some_and(|lease| {
            matches!(lease.status, Status::Active) && self.processes.live(lease.pid).is_ok()
        })
    }

    pub fn close(&mut self, id: u32) -> Option<u32> {
        self.services
            .leases
            .remove(&id)
            .filter(|lease| matches!(lease.status, Status::Active))
            .map(|lease| lease.pid)
    }

    pub fn owner(&self, name: &str) -> Option<u32> {
        self.services
            .registry
            .get(name)
            .map(|service| service.owner)
    }
}
