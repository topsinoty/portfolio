use crate::effect::EventKind;
use crate::model::{ProcessState, ProgramKind, Reason, Stdio};
use crate::services::{Access, Status};
use crate::wit;
use topsi_core::wit::types;

macro_rules! mirror {
    ($model:ty, $wit:ty, [$($case:ident),+]) => {
        impl From<$model> for $wit {
            fn from(value: $model) -> Self {
                match value {
                    $(<$model>::$case => Self::$case,)+
                }
            }
        }

        impl From<$wit> for $model {
            fn from(value: $wit) -> Self {
                match value {
                    $(<$wit>::$case => Self::$case,)+
                }
            }
        }
    };
}

mirror!(ProgramKind, wit::ProgramKind, [Command, Window, Session]);
mirror!(Stdio, wit::Stdio, [Inherit, Pipe]);
mirror!(
    ProcessState,
    wit::ProcessState,
    [Starting, Running, Stopping]
);
mirror!(
    Reason,
    wit::Reason,
    [Exit, Killed, Crash, Timeout, Hung, Memory, Shutdown]
);
mirror!(
    EventKind,
    wit::EventKind,
    [
        Starting, Running, Stopping, Exited, Caps, Cwd, Mounts, Interfaces, Log
    ]
);
mirror!(Access, types::Access, [Open, System, Declared, Ask]);
mirror!(Status, wit::LeaseStatus, [Asking, Opening, Active]);
