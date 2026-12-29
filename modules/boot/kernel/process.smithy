$version: "2"

namespace os.process

use os.types#Amount
use os.types#Id
use os.types#Ids
use os.types#Interrupted
use os.types#ModuleId
use os.types#ProcessId
use os.types#Rejected
use os.types#ThreadId

/// The single process interface for the loader, utilities and authorized programs.
service Process {
    version: "0.5.0"
    operations: [
        Spawn
        ForkThread
        Resume
        Suspend
        Yield
        Wait
        Inspect
        Kill
        Origin
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Create a stopped process for a validated staged module under loader authority, and return it with its initial thread. The process can accept calls once that thread is WAITING. Refused with MISSING for a module that is not staged, UNSUPPORTED for an image the platform cannot run and EXHAUSTED without a thread left.
operation Spawn {
    input := {
        @required
        module: ModuleId
    }

    output := {
        @required
        process: ProcessId

        @required
        thread: ThreadId
    }
}

/// Create a suspended thread at a declared local entry. Refused with MISSING for an unknown process, CLOSED for an ended one and EXHAUSTED above a thread limit.
operation ForkThread {
    input := {
        @required
        process: ProcessId

        @required
        entry: Id
    }

    output := {
        @required
        thread: ThreadId
    }
}

/// Remove the suspension of a process or of one thread without satisfying outstanding waits. Refused with MISSING for an unknown target and CLOSED for an ended one.
@idempotent
operation Resume {
    input := {
        @required
        target: Id
    }
}

/// Preserve the continuation of a process or of one thread and prevent its scheduling. Refused with MISSING for an unknown target and CLOSED for an ended one.
@idempotent
operation Suspend {
    input := {
        @required
        target: Id
    }
}

/// Relinquish the current thread's turn.
operation Yield {}

/// Read the retained exit status of a process that has ended. Refused with BUSY while it still runs, MISSING for an unknown process and CONFLICT for the caller itself.
@readonly
operation Wait {
    input := {
        @required
        process: ProcessId
    }

    output := {
        @required
        end: End

        code: Integer
    }
}

/// Return the current lifecycle state of a process or of one thread. Refused with MISSING for an unknown target.
@readonly
operation Inspect {
    input := {
        @required
        target: Id
    }

    output := {
        @required
        state: State
    }
}

/// Stop all threads and reclaim process-owned resources. Refused with MISSING for an unknown process and CLOSED for an ended one.
operation Kill {
    input := {
        @required
        process: ProcessId
    }
}

/// Return the process whose call the current thread handles, the roles the loader bound that process to, and the tick the kernel accepted it. The process is controller, without roles, for a call the bootloader made. Refused with MISSING for a thread that handles no call.
@readonly
operation Origin {
    output := {
        @required
        process: Id

        @required
        tick: Amount

        @required
        roles: Ids
    }
}

enum State {
    SUSPENDED
    READY
    RUNNING
    WAITING
    ACTIVE
    TERMINATED
}

enum End {
    EXITED
    KILLED
    FAULTED
}
