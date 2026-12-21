use crate::services::{InterfaceState, Provider, Service, Status};
use crate::{DENIED, Machine};
use serde::{Deserialize, Serialize};
use tsify::{Ts, Tsify};
use wasm_bindgen::prelude::*;

#[derive(Serialize, Deserialize, Tsify)]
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

#[wasm_bindgen]
impl Machine {
    pub fn provide(&mut self, input: Ts<Provider>, owner: u32) -> Result<(), JsError> {
        self.available()?;
        let provider = input.to_rust()?;
        if owner != 1 {
            provider
                .check_owner(self.processes.live(owner).map_err(JsError::new)?)
                .map_err(JsError::new)?;
        }
        if self.services.registry.contains_key(&provider.name) {
            return Err(JsError::new("CONFLICT"));
        }
        self.services
            .registry
            .insert(provider.name.clone(), Service { provider, owner });
        Ok(())
    }

    pub fn withdraw(&mut self, name: String) -> Result<Ts<Revoked>, JsError> {
        Ok(self.revoke(vec![name], None).into_ts()?)
    }

    pub fn release(&mut self, pid: u32) -> Result<Ts<Revoked>, JsError> {
        let names = self
            .services
            .registry
            .iter()
            .filter(|(_, s)| s.owner == pid)
            .map(|(name, _)| name.clone())
            .collect();
        Ok(self.revoke(names, Some(pid)).into_ts()?)
    }

    pub fn reserve(
        &mut self,
        pid: u32,
        name: String,
        focused: bool,
        activated: bool,
    ) -> Result<u32, JsError> {
        let task = self.processes.live(pid).map_err(JsError::new)?;
        self.services
            .reserve(task, name, focused, activated)
            .map_err(JsError::new)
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

    pub fn confirm(&mut self, id: u32, allowed: bool, focused: bool) -> Result<(), JsError> {
        let lease = self
            .services
            .leases
            .get_mut(&id)
            .ok_or_else(|| JsError::new("CANCELLED"))?;
        self.processes.live(lease.pid).map_err(JsError::new)?;
        if !matches!(lease.status, Status::Asking) {
            return Err(JsError::new(DENIED));
        }
        if !allowed {
            self.deny(id);
            return Err(JsError::new(DENIED));
        }
        if !focused {
            return Err(JsError::new(DENIED));
        }
        lease.status = Status::Opening;
        Ok(())
    }

    pub fn activate(&mut self, id: u32) -> Result<(), JsError> {
        let lease = self
            .services
            .leases
            .get_mut(&id)
            .ok_or_else(|| JsError::new("CANCELLED"))?;
        self.processes.live(lease.pid).map_err(JsError::new)?;
        if !matches!(lease.status, Status::Opening) {
            return Err(JsError::new(DENIED));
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

    pub fn interfaces(&self) -> Result<Vec<Ts<InterfaceState>>, JsError> {
        Ok(self
            .services
            .snapshot()
            .map(|record| record.into_ts())
            .collect::<Result<_, _>>()?)
    }
}
