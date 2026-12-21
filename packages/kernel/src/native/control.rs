use crate::model::{Details, Executable, Exit, Process, Start};
use crate::{Machine, Result};

impl Machine {
    pub fn available(&self) -> Result<()> {
        self.processes.available()
    }

    pub fn spawn(&mut self, executable: Executable, start: Start) -> Result<Details> {
        let pid = self.processes.spawn(executable, start)?;
        Ok(self.processes.task(pid)?.info.clone())
    }

    pub fn ps(&self) -> Vec<Process> {
        self.processes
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
            })
            .collect()
    }

    pub fn ready(&mut self, pid: u32) -> bool {
        self.processes.ready(pid)
    }

    pub fn kill(&self, caller: u32, pid: u32) -> Result<()> {
        self.processes.can_kill(caller, pid)
    }

    pub fn stop(&mut self, outcome: Exit) -> Result<Option<Vec<u32>>> {
        self.processes.stop(outcome)
    }

    pub fn wait(&mut self, caller: u32, pid: u32) -> Result<Option<Exit>> {
        self.processes.wait(caller, pid)
    }

    pub fn complete(&mut self, pid: u32) -> Result<bool> {
        let (_, retain) = self.processes.complete(pid)?;
        Ok(retain)
    }

    pub fn forget(&mut self, pid: u32) {
        self.processes.forget(pid);
    }

    pub fn timers(&mut self, pid: u32, count: u32) -> Result<()> {
        self.processes.task(pid)?.info.timers = count;
        Ok(())
    }

    pub fn window(&mut self, pid: u32, id: Option<String>) -> Result<()> {
        self.processes.task(pid)?.info.window = id;
        Ok(())
    }

    pub fn measure(&mut self, pid: u32, bytes: f64) -> Result<()> {
        if !(0.0..=9_007_199_254_740_991.0).contains(&bytes) || bytes.fract() != 0.0 {
            return Err("INVALID_SIZE");
        }
        self.processes.task(pid)?.info.measured_bytes = Some(bytes);
        Ok(())
    }

    pub fn cwd(&self, pid: u32) -> Result<String> {
        Ok(self.processes.live(pid)?.info.cwd.clone())
    }

    pub fn chdir(&mut self, pid: u32, path: String) -> Result<()> {
        let task = self.processes.live(pid)?;
        if !(task.grants.system && task.grants.can_chdir) {
            return Err(crate::DENIED);
        }
        self.processes.task(pid)?.info.cwd = path;
        Ok(())
    }
}
