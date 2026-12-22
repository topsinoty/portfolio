use crate::services::{InterfaceState, Provider, Service, Status};
use crate::{DENIED, Machine, Result};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
pub struct Revoked {
    pub names: Vec<String>,
    pub handles: Vec<u32>,
}

impl Machine {
    fn revoke(&mut self, names: Vec<String>, pid: Option<u32>) -> Revoked {
        for name in &names {
            self.services.registry.remove(name);
        }
        let mut handles = Vec::new();
        self.services.leases.retain(|id, lease| {
            if Some(lease.pid) == pid || names.contains(&lease.name) {
                handles.push(*id);
                return false;
            }
            true
        });
        Revoked { names, handles }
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
    ) -> Result<u32> {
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

    pub fn activate(&mut self, id: u32) -> Result<()> {
        let lease = self.services.leases.get_mut(&id).ok_or("CANCELLED")?;
        self.processes.live(lease.pid)?;
        if !matches!(lease.status, Status::Opening) {
            return Err(DENIED);
        }
        lease.status = Status::Active;
        Ok(())
    }

    pub fn valid(&self, id: u32) -> bool {
        self.services.leases.get(&id).is_some_and(|lease| {
            matches!(lease.status, Status::Active) && self.processes.live(lease.pid).is_ok()
        })
    }

    pub fn close(&mut self, id: u32) {
        self.services.leases.remove(&id);
    }

    pub fn interfaces(&self) -> Vec<InterfaceState> {
        self.services.snapshot().collect()
    }
}
