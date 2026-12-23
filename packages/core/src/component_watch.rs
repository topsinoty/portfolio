use crate::component::wit;
use crate::watch::{Fault, Pulse, WatchCommand, WatchEffect, WatchState};
use crate::wit::types;

fn fault(value: Fault) -> types::Fault {
    match value {
        Fault::Hung => types::Fault::Hung,
        Fault::Memory => types::Fault::Memory,
        Fault::Crash => types::Fault::Crash,
    }
}

impl From<wit::WatchCommand> for WatchCommand {
    fn from(value: wit::WatchCommand) -> Self {
        match value {
            wit::WatchCommand::Start(start) => Self::Start {
                id: start.id,
                policy: start.policy.into(),
            },
            wit::WatchCommand::Timer(wit::Tick { id, token }) => Self::Timer { id, token },
            wit::WatchCommand::Pong(pong) => Self::Pong {
                id: pong.id,
                token: pong.token,
                pulse: Pulse {
                    resident: pong.pulse.resident,
                    heap: pong.pulse.heap,
                },
            },
            wit::WatchCommand::Crash(wit::Tick { id, token }) => Self::Crash { id, token },
            wit::WatchCommand::Stop(id) => Self::Stop { id },
        }
    }
}

impl From<WatchEffect> for wit::WatchEffect {
    fn from(value: WatchEffect) -> Self {
        match value {
            WatchEffect::Ping { id, token } => Self::Ping(wit::Tick { id, token }),
            WatchEffect::Schedule { id, token, delay } => {
                Self::Schedule(wit::Schedule { id, token, delay })
            }
            WatchEffect::Cancel { id, token } => Self::Cancel(wit::Tick { id, token }),
            WatchEffect::Failed { id, reason } => Self::Failed(wit::Failure {
                id,
                reason: fault(reason),
            }),
            WatchEffect::Stopped { id } => Self::Stopped(id),
            WatchEffect::Rejected { id, error } => Self::Rejected(wit::Rejection { id, error }),
        }
    }
}

impl From<WatchState> for wit::WatchState {
    fn from(value: WatchState) -> Self {
        Self {
            id: value.id,
            policy: value.policy.into(),
            token: value.token,
            deadline: value.deadline,
        }
    }
}

impl From<wit::WatchState> for WatchState {
    fn from(value: wit::WatchState) -> Self {
        Self {
            id: value.id,
            policy: value.policy.into(),
            token: value.token,
            deadline: value.deadline,
        }
    }
}
