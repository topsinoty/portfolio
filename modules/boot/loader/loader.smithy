$version: "2"

namespace os.loader

use os.types#Arguments
use os.types#Contract
use os.types#Contracts
use os.types#Id
use os.types#InstanceId
use os.types#Interrupted
use os.types#Manifest
use os.types#ModuleId
use os.types#ProcessId
use os.types#Rejected

/// Admit executable bytes, resolve roles and manage live bindings.
service Loader {
    version: "0.6.0"
    operations: [
        Inspect
        Load
        Approve
        Activate
        Locate
        Require
        Deactivate
        Unload
        Replace
        ListReleases
        GetRelease
        Open
        Show
        Input
        Launch
        Cancel
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Validate the supplied bytes without retaining or running them. Refused with INVALID for contents that do not match each other or a trusted release, UNSUPPORTED for another execution profile and EXHAUSTED above the profile's artifact limit.
@readonly
operation Inspect {
    input := {
        @required
        artifact: Blob
    }

    output := {
        @required
        module: ModuleId

        @required
        manifest: Manifest
    }
}

/// Stage verified bytes for this epoch without execution or grants. The same bytes always give the same module. A module staged here never takes a role or a name from one the plan seeded. Refused with CONFLICT when another staged module has its manifest name, and as Inspect is.
@idempotent
operation Load {
    input := {
        @required
        artifact: Blob
    }

    output := {
        @required
        module: ModuleId
    }
}

/// Record that the visitor approves every need the manifest of a loaded module declares. Until then a process of it starts without rights. The deployment's policy never applies to such a module, and this never applies to a seed. Processes already running keep the rights they have. Refused with MISSING for a module that is not staged.
@idempotent
operation Approve {
    input := {
        @required
        module: ModuleId
    }
}

/// Start one module and atomically publish its declared ready exports. An active module returns the instance it already has. Refused with MISSING for an unstaged module or a required import that nothing provides, CONFLICT for an ambiguous provider or an import cycle, and DENIED for a facility the policy does not name its role for.
@idempotent
operation Activate {
    input := {
        @required
        module: ModuleId
    }

    output := {
        @required
        instance: InstanceId
    }
}

/// Select or start a provider of this exact role. Refused with MISSING when no staged module supplies the role, CONFLICT when several do and the plan chooses none, and as Activate is.
@idempotent
operation Require {
    input := {
        @required
        role: Contract
    }

    output := {
        @required
        instance: InstanceId
    }
}

/// Withdraw, drain and stop when no required users remain. Refused with MISSING for an unknown instance and BUSY while another instance, an open application or a running program requires it.
operation Deactivate {
    input := {
        @required
        instance: InstanceId
    }
}

/// Release inactive staged bytes. Refused with MISSING for a module that is not staged and BUSY while an instance, an open application or a running program uses it, or a withdrawn instance has not drained.
operation Unload {
    input := {
        @required
        module: ModuleId
    }
}

/// Switch compatible providers at one publication boundary. Refused with MISSING for an unknown instance, INVALID when the exports differ, BUSY while it is already being replaced or holds an exclusive resource, TIMEOUT when the successor is not ready in time, and as Load and Activate are. FAILED when the successor ends first. The old provider keeps serving unless the call succeeds.
operation Replace {
    input := {
        @required
        instance: InstanceId

        @required
        artifact: Blob
    }

    output := {
        @required
        replacement: InstanceId
    }
}

/// Resolve a live loader instance to its process for authorized supervision. Refused with MISSING for an unknown instance.
@readonly
operation Locate {
    input := {
        @required
        instance: InstanceId
    }

    output := {
        @required
        process: ProcessId
    }
}

/// List the contract releases this loader trusts. It admits an artifact only against these.
@readonly
operation ListReleases {
    output := {
        @required
        contracts: Contracts
    }
}

/// Return the exact bundle bytes of one trusted release, or MISSING for any other contract.
@readonly
operation GetRelease {
    input := {
        @required
        contract: Contract
    }

    output := {
        @required
        bundle: Blob
    }
}

/// Start the application with this manifest name in a fresh process of its own, which ends with its caller. Nothing is sent to it yet. Refused with MISSING when no staged application has the name, CONFLICT when several do, and as Activate is.
operation Open {
    input := {
        @required
        application: Id
    }

    output := {
        @required
        process: ProcessId
    }
}

/// Send Application.Show to an application the caller opened, without waiting for it. Refused with MISSING for any other process and EXHAUSTED while it has too many calls waiting.
operation Show {
    input := {
        @required
        process: ProcessId
    }
}

/// Send Application.Input to an application the caller opened, without waiting for it. Refused as Show is.
operation Input {
    input := {
        @required
        process: ProcessId

        @required
        text: String

        @required
        entered: Boolean
    }
}

/// Start the program with this manifest name in a fresh process, hand it the arguments through Program Run and return before it ends. The program ends with its caller. If the caller is an open application, it receives the result once through Application.Finish. Refused with MISSING when no staged program has the name, CONFLICT when several do, and as Activate is.
operation Launch {
    input := {
        @required
        program: Id

        @required
        arguments: Arguments
    }

    output := {
        @required
        process: ProcessId
    }
}

/// Stop an application the caller opened or a program it launched. Refused with MISSING for any other process and one that has ended.
operation Cancel {
    input := {
        @required
        process: ProcessId
    }
}
