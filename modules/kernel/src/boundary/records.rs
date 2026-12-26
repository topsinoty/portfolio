use crate::model::{Details, Executable, Exit, Grants, Process, Start, Task};
use crate::services::{Lease, Provider, Service};
use crate::wit;

impl From<Exit> for wit::Exit {
    fn from(value: Exit) -> Self {
        Self {
            pid: value.pid,
            reason: value.reason.into(),
            code: value.code,
        }
    }
}

impl From<wit::Exit> for Exit {
    fn from(value: wit::Exit) -> Self {
        Self {
            pid: value.pid,
            reason: value.reason.into(),
            code: value.code,
        }
    }
}

impl From<Grants> for wit::Grants {
    fn from(value: Grants) -> Self {
        Self {
            system: value.system,
            can_spawn: value.can_spawn,
            can_manage: value.can_manage,
            can_chdir: value.can_chdir,
            read: value.read,
            write: value.write,
            uses: value.uses,
        }
    }
}

impl From<wit::Grants> for Grants {
    fn from(value: wit::Grants) -> Self {
        Self {
            system: value.system,
            can_spawn: value.can_spawn,
            can_manage: value.can_manage,
            can_chdir: value.can_chdir,
            read: value.read,
            write: value.write,
            uses: value.uses,
        }
    }
}

impl From<wit::Executable> for Executable {
    fn from(value: wit::Executable) -> Self {
        Self {
            name: value.name,
            package: value.package,
            version: value.version,
            kind: value.kind.into(),
            memory: value.memory,
        }
    }
}

impl From<wit::Start> for Start {
    fn from(value: wit::Start) -> Self {
        Self {
            grants: value.grants.into(),
            caller: value.caller,
            started_at: value.started_at,
            cwd: value.cwd,
            args: value.args,
            window: value.window,
            stdio: value.stdio.into(),
        }
    }
}

impl From<Details> for wit::Details {
    fn from(value: Details) -> Self {
        Self {
            pid: value.pid,
            parent_pid: value.parent_pid,
            name: value.name,
            package: value.package,
            version: value.version,
            state: value.state.into(),
            args: value.args,
            started_at: value.started_at,
            cwd: value.cwd,
            timers: value.timers,
            window: value.window,
            declared_memory: value.declared_memory,
            measured_bytes: value.measured_bytes,
        }
    }
}

impl From<wit::Details> for Details {
    fn from(value: wit::Details) -> Self {
        Self {
            pid: value.pid,
            parent_pid: value.parent_pid,
            name: value.name,
            package: value.package,
            version: value.version,
            state: value.state.into(),
            args: value.args,
            started_at: value.started_at,
            cwd: value.cwd,
            timers: value.timers,
            window: value.window,
            declared_memory: value.declared_memory,
            measured_bytes: value.measured_bytes,
        }
    }
}

impl From<Process> for wit::Process {
    fn from(value: Process) -> Self {
        Self {
            info: value.info.into(),
            handles: value.handles,
        }
    }
}

impl From<Task> for wit::Task {
    fn from(value: Task) -> Self {
        Self {
            info: value.info.into(),
            grants: value.grants.into(),
            caller: value.caller,
            outcome: value.outcome.map(Into::into),
            stdio: value.stdio.into(),
        }
    }
}

impl From<wit::Task> for Task {
    fn from(value: wit::Task) -> Self {
        Self {
            info: value.info.into(),
            grants: value.grants.into(),
            caller: value.caller,
            outcome: value.outcome.map(Into::into),
            stdio: value.stdio.into(),
        }
    }
}

impl From<Provider> for wit::Provider {
    fn from(value: Provider) -> Self {
        Self {
            name: value.name,
            version: value.version,
            provider: value.provider,
            access: value.access.into(),
            exclusive: value.exclusive,
            device: value.device,
        }
    }
}

impl From<wit::Provider> for Provider {
    fn from(value: wit::Provider) -> Self {
        Self {
            name: value.name,
            version: value.version,
            provider: value.provider,
            access: value.access.into(),
            exclusive: value.exclusive,
            device: value.device,
        }
    }
}

impl From<Service> for wit::Service {
    fn from(value: Service) -> Self {
        Self {
            provider: value.provider.into(),
            owner: value.owner,
        }
    }
}

impl From<wit::Service> for Service {
    fn from(value: wit::Service) -> Self {
        Self {
            provider: value.provider.into(),
            owner: value.owner,
        }
    }
}

impl From<Lease> for wit::Lease {
    fn from(value: Lease) -> Self {
        Self {
            name: value.name,
            pid: value.pid,
            status: value.status.into(),
        }
    }
}

impl From<wit::Lease> for Lease {
    fn from(value: wit::Lease) -> Self {
        Self {
            name: value.name,
            pid: value.pid,
            status: value.status.into(),
        }
    }
}
