use crate::contract::MachineState;
use crate::process::Processes;
use crate::services::Services;
use crate::wit;

pub fn state(value: MachineState) -> wit::MachineState {
    let processes = value.processes;
    let services = value.services;
    wit::MachineState {
        processes: wit::Processes {
            active: processes
                .active
                .into_iter()
                .map(|(pid, task)| (pid, task.into()))
                .collect(),
            waiting: processes.waiting.into_iter().collect(),
            completed: processes
                .completed
                .into_iter()
                .map(|(pid, (caller, exit))| (pid, (caller, exit.into())))
                .collect(),
            last_pid: processes.last_pid,
        },
        home: value.home,
        mounts: value.mounts,
        services: wit::Services {
            registry: services
                .registry
                .into_iter()
                .map(|(name, service)| (name, service.into()))
                .collect(),
            leases: services
                .leases
                .into_iter()
                .map(|(id, lease)| (id, lease.into()))
                .collect(),
            denied: services.denied.into_iter().collect(),
            last_id: services.last_id,
        },
        sequence: value.sequence,
        programs: value.programs,
    }
}

pub fn restored(value: wit::MachineState) -> MachineState {
    let processes = value.processes;
    let services = value.services;
    MachineState {
        processes: Processes {
            active: processes
                .active
                .into_iter()
                .map(|(pid, task)| (pid, task.into()))
                .collect(),
            waiting: processes.waiting.into_iter().collect(),
            completed: processes
                .completed
                .into_iter()
                .map(|(pid, (caller, exit))| (pid, (caller, exit.into())))
                .collect(),
            last_pid: processes.last_pid,
        },
        home: value.home,
        mounts: value.mounts,
        services: Services {
            registry: services
                .registry
                .into_iter()
                .map(|(name, service)| (name, service.into()))
                .collect(),
            leases: services
                .leases
                .into_iter()
                .map(|(id, lease)| (id, lease.into()))
                .collect(),
            denied: services.denied.into_iter().collect(),
            last_id: services.last_id,
        },
        sequence: value.sequence,
        programs: value.programs,
    }
}
