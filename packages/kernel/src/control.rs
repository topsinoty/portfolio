use crate::model::{Details, Executable, Exit, Process, Reason, Start};
use crate::{Machine, Result};
use topsi_core::paths::{absolute, normalize};
use topsi_core::system::{FileInfo, Kind};

impl Machine {
    pub fn available(&self) -> Result<()> {
        self.processes.available()
    }

    pub fn register(&mut self, name: String) -> Result<()> {
        self.available()?;
        if !self.programs.insert(name) {
            return Err("CONFLICT");
        }
        Ok(())
    }

    pub fn unregister(&mut self, name: &str) {
        self.programs.remove(name);
    }

    pub fn spawn(&mut self, executable: Executable, mut start: Start) -> Result<Details> {
        self.available()?;
        if !self.programs.contains(&executable.name) {
            return Err("NOT_FOUND");
        }
        start.cwd = Some(normalize(start.cwd.as_deref().unwrap_or(&self.home))?);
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

    pub fn stop(
        &mut self,
        pid: u32,
        reason: Reason,
        code: Option<f64>,
    ) -> Result<(Exit, Option<Vec<u32>>)> {
        let outcome = reason.exit(pid, code);
        Ok((outcome, self.processes.stop(outcome)?))
    }

    pub fn wait(&mut self, caller: u32, pid: Option<f64>) -> Result<Option<Exit>> {
        let pid = pid
            .filter(|pid| pid.fract() == 0.0 && (1.0..=f64::from(u32::MAX)).contains(pid))
            .ok_or("NOT_FOUND")?;
        self.processes.wait(caller, pid as u32)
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

    pub fn locate(&self, pid: u32, path: &str) -> Result<String> {
        absolute(path, &self.cwd(pid)?)
    }

    pub fn chdir(&mut self, pid: u32, path: &str, info: Option<FileInfo>) -> Result<()> {
        let task = self.processes.live(pid)?;
        if !(task.grants.system && task.grants.can_chdir) {
            return Err(crate::DENIED);
        }
        if info.is_none_or(|info| info.kind != Kind::Directory) {
            return Err("NOT_DIRECTORY");
        }
        self.processes.task(pid)?.info.cwd = normalize(path)?;
        Ok(())
    }
}
