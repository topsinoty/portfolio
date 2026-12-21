use crate::Machine;
use crate::model::{Details, Executable, Outcome, Process, Start};
use tsify::{Ts, Tsify};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
impl Machine {
    pub fn available(&self) -> Result<(), JsError> {
        self.processes.available().map_err(JsError::new)
    }

    pub fn spawn(
        &mut self,
        executable: Ts<Executable>,
        start: Ts<Start>,
    ) -> Result<Ts<Details>, JsError> {
        let pid = self
            .processes
            .spawn(executable.to_rust()?, start.to_rust()?)
            .map_err(JsError::new)?;
        Ok(self
            .processes
            .task(pid)
            .map_err(JsError::new)?
            .info
            .into_ts()?)
    }

    pub fn ps(&self) -> Result<Vec<Ts<Process>>, JsError> {
        Ok(self
            .processes
            .active
            .values()
            .map(|task| {
                let handles = self
                    .services
                    .leases
                    .values()
                    .filter(|lease| {
                        lease.pid == task.info.pid
                            && matches!(lease.status, crate::services::Status::Active)
                    })
                    .map(|lease| lease.name.clone())
                    .collect();
                Process {
                    info: task.info.clone(),
                    handles,
                }
                .into_ts()
            })
            .collect::<Result<_, _>>()?)
    }

    pub fn ready(&mut self, pid: u32) -> bool {
        self.processes.ready(pid)
    }

    pub fn kill(&self, caller: u32, pid: u32) -> Result<(), JsError> {
        self.processes.can_kill(caller, pid).map_err(JsError::new)
    }

    pub fn stop(&mut self, outcome: Ts<Outcome>) -> Result<Option<Vec<u32>>, JsError> {
        self.processes
            .stop(outcome.to_rust()?)
            .map_err(JsError::new)
    }

    pub fn wait(&mut self, caller: u32, pid: u32) -> Result<Option<Ts<Outcome>>, JsError> {
        let outcome = self.processes.wait(caller, pid).map_err(JsError::new)?;
        Ok(outcome.map(|exit| exit.into_ts()).transpose()?)
    }

    pub fn complete(&mut self, pid: u32) -> Result<bool, JsError> {
        let (_, retain) = self.processes.complete(pid).map_err(JsError::new)?;
        Ok(retain)
    }

    pub fn forget(&mut self, pid: u32) {
        self.processes.forget(pid);
    }

    pub fn timers(&mut self, pid: u32, count: u32) -> Result<(), JsError> {
        self.processes.task(pid).map_err(JsError::new)?.info.timers = count;
        Ok(())
    }

    pub fn window(&mut self, pid: u32, id: Option<String>) -> Result<(), JsError> {
        self.processes.task(pid).map_err(JsError::new)?.info.window = id;
        Ok(())
    }

    pub fn measure(&mut self, pid: u32, bytes: f64) -> Result<(), JsError> {
        if !(0.0..=9_007_199_254_740_991.0).contains(&bytes) || bytes.fract() != 0.0 {
            return Err(JsError::new("INVALID_SIZE"));
        }
        self.processes
            .task(pid)
            .map_err(JsError::new)?
            .info
            .measured_bytes = Some(bytes);
        Ok(())
    }

    pub fn cwd(&self, pid: u32) -> Result<String, JsError> {
        Ok(self
            .processes
            .live(pid)
            .map_err(JsError::new)?
            .info
            .cwd
            .clone())
    }

    pub fn chdir(&mut self, pid: u32, path: String) -> Result<(), JsError> {
        let task = self.processes.live(pid).map_err(JsError::new)?;
        if !(task.grants.system && task.grants.can_chdir) {
            return Err(JsError::new(crate::DENIED));
        }
        self.processes.task(pid).map_err(JsError::new)?.info.cwd = path;
        Ok(())
    }
}
