use crate::model::{Executable, Exit, Grants, ProcessState, ProgramKind, Start, Task};
use crate::{DENIED, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use tsify::Tsify;

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[tsify(hashmap_as_object)]
pub struct Processes {
    pub active: BTreeMap<u32, Task>,
    waiting: BTreeSet<u32>,
    completed: BTreeMap<u32, (u32, Exit)>,
    last_pid: u32,
}

impl Processes {
    pub fn new(version: String, now: f64) -> Self {
        let kernel = Executable {
            name: "kernel".into(),
            package: "kernel".into(),
            version,
            kind: ProgramKind::Session,
            memory: None,
        };
        let start = Start {
            grants: Grants::default(),
            caller: 0,
            cwd: Some("/".into()),
            window: None,
            args: vec![],
            started_at: now,
        };
        Self {
            active: BTreeMap::from([(1, Task::new(1, kernel, start))]),
            waiting: BTreeSet::new(),
            completed: BTreeMap::new(),
            last_pid: 1,
        }
    }

    pub fn available(&self) -> Result<()> {
        self.live(1).map(|_| ()).map_err(|_| "UNAVAILABLE")
    }

    pub fn live(&self, pid: u32) -> Result<&Task> {
        self.active
            .get(&pid)
            .filter(|task| task.outcome.is_none())
            .ok_or("CANCELLED")
    }

    pub fn task(&mut self, pid: u32) -> Result<&mut Task> {
        self.active.get_mut(&pid).ok_or("NOT_FOUND")
    }

    pub fn spawn(&mut self, executable: Executable, start: Start) -> Result<u32> {
        self.available()?;
        if start.caller != 1 {
            let grants = &self.live(start.caller)?.grants;
            if !(grants.system && grants.can_spawn) {
                return Err(DENIED);
            }
        }
        if start.window.is_some() && !displays(&start.grants) {
            return Err(DENIED);
        }
        let pid = self.last_pid.checked_add(1).ok_or("PROCESS_LIMIT")?;
        self.last_pid = pid;
        self.active.insert(pid, Task::new(pid, executable, start));
        Ok(pid)
    }

    pub fn ready(&mut self, pid: u32) -> bool {
        if let Some(task) = self.active.get_mut(&pid)
            && task.info.state == ProcessState::Starting
        {
            task.info.state = ProcessState::Running;
            return true;
        }
        false
    }

    pub fn timed_out(&self, pid: u32) -> bool {
        self.active
            .get(&pid)
            .is_some_and(|task| task.outcome.is_none() && task.info.state == ProcessState::Starting)
    }

    pub fn can_kill(&self, caller: u32, pid: u32) -> Result<()> {
        if pid == 1 {
            return Err(DENIED);
        }
        let grants = &self.live(caller)?.grants;
        let target = self.active.get(&pid).ok_or("NOT_FOUND")?;
        if caller == 1 || caller == target.caller || (grants.can_manage && grants.system) {
            return Ok(());
        }
        Err(DENIED)
    }

    pub fn stop(&mut self, outcome: Exit) -> Result<Option<Vec<u32>>> {
        let pid = outcome.pid;
        let task = self.task(pid)?;
        if task.outcome.is_some() {
            return Ok(None);
        }
        task.outcome = Some(outcome);
        task.info.state = ProcessState::Stopping;
        let children = self
            .active
            .iter()
            .filter(|(_, child)| child.info.parent_pid == pid)
            .map(|(id, _)| *id)
            .collect();
        Ok(Some(children))
    }

    pub fn wait(&mut self, caller: u32, pid: u32) -> Result<Option<Exit>> {
        self.live(caller)?;
        let owner = self
            .active
            .get(&pid)
            .map(|task| task.caller)
            .or_else(|| self.completed.get(&pid).map(|(owner, _)| *owner))
            .ok_or("NOT_FOUND")?;
        if pid == 1 || (caller != 1 && owner != caller) {
            return Err(DENIED);
        }
        if let Some((_, outcome)) = self.completed.remove(&pid) {
            return Ok(Some(outcome));
        }
        if !self.waiting.insert(pid) {
            return Err("BUSY");
        }
        Ok(None)
    }

    pub fn complete(&mut self, pid: u32) -> Result<(Exit, bool)> {
        let outcome = self.task(pid)?.outcome.ok_or("BUSY")?;
        let task = self.active.remove(&pid).ok_or("NOT_FOUND")?;
        let retain = !self.waiting.remove(&pid) && self.available().is_ok();
        if retain {
            self.completed.insert(pid, (task.caller, outcome));
        }
        if pid == 1 {
            self.completed.clear();
        }
        Ok((outcome, retain))
    }

    pub fn forget(&mut self, pid: u32) {
        self.completed.remove(&pid);
    }
}

fn displays(grants: &crate::model::Grants) -> bool {
    grants.system
        || grants
            .uses
            .as_ref()
            .is_some_and(|uses| uses.iter().any(|name| name == "display@1"))
}

#[cfg(test)]
mod tests {
    use super::displays;
    use crate::model::Grants;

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
    fn only_system_programs_and_display_grants_get_windows() {
        assert!(displays(&grants(true, None)));
        assert!(displays(&grants(false, Some(vec!["display@1".into()]))));
        assert!(!displays(&grants(false, Some(vec!["workspace@1".into()]))));
        assert!(!displays(&grants(false, None)));
    }
}
