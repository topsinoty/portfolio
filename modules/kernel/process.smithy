$version: "2"

namespace os.process

use os.types#Amount
use os.types#Id
use os.types#Ids
use os.types#Interrupted
use os.types#Rejected

/// The single process interface for the loader, utilities and authorized programs.
service Process {
    version: "0.4.2"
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

/// Create a stopped process for a validated staged module under loader authority, and return it with its initial thread. The process can accept calls once that thread is WAITING.
operation Spawn {
    input := {
        @required
        module: Id
    }

    output := {
        @required
        process: Id

        @required
        thread: Id
    }
}

/// Create a suspended thread at a declared local entry.
operation ForkThread {
    input := {
        @required
        process: Id

        @required
        entry: Id
    }

    output := {
        @required
        thread: Id
    }
}

/// Remove the applicable suspension without satisfying outstanding waits.
operation Resume {
    input := {
        @required
        target: Id
    }
}

/// Preserve continuation and prevent scheduling.
operation Suspend {
    input := {
        @required
        target: Id
    }
}

/// Relinquish the current thread's turn.
operation Yield {}

/// Wait for termination and read the retained exit status.
operation Wait {
    input := {
        @required
        process: Id
    }

    output := {
        @required
        end: os.types#End

        code: Integer
    }
}

/// Return the current lifecycle state.
operation Inspect {
    input := {
        @required
        target: Id
    }

    output := {
        @required
        state: os.types#State
    }
}

/// Stop all threads and reclaim process-owned resources.
operation Kill {
    input := {
        @required
        process: Id
    }
}

/// Return the process whose call the current thread handles, the roles the loader bound that process to, and the tick the kernel accepted it. A thread that handles no call is MISSING.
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
