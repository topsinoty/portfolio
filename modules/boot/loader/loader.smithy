$version: "2"

namespace os.loader

use os.types#Arguments
use os.types#Contract
use os.types#Contracts
use os.types#Id
use os.types#Interrupted
use os.types#Manifest
use os.types#Rejected

/// Admit executable bytes, resolve roles and manage live bindings.
service Loader {
    version: "0.4.1"
    operations: [
        Inspect
        Load
        Activate
        Locate
        Require
        Deactivate
        Unload
        Replace
        ListReleases
        GetRelease
        Launch
        Cancel
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Validate the supplied bytes without retaining or running them.
operation Inspect {
    input := {
        @required
        artifact: Blob
    }

    output := {
        @required
        module: Id

        @required
        manifest: Manifest
    }
}

/// Stage verified bytes for this epoch without execution or grants.
operation Load {
    input := {
        @required
        artifact: Blob
    }

    output := {
        @required
        module: Id
    }
}

/// Start one module and atomically publish its declared ready exports.
operation Activate {
    input := {
        @required
        module: Id
    }

    output := {
        @required
        instance: Id
    }
}

/// Select or start a provider of this exact role.
operation Require {
    input := {
        @required
        role: Contract
    }

    output := {
        @required
        instance: Id
    }
}

/// Withdraw, drain and stop when no required users remain.
operation Deactivate {
    input := {
        @required
        instance: Id
    }
}

/// Release inactive staged bytes.
operation Unload {
    input := {
        @required
        module: Id
    }
}

/// Switch compatible providers at one publication boundary.
operation Replace {
    input := {
        @required
        instance: Id

        @required
        artifact: Blob
    }

    output := {
        @required
        replacement: Id
    }
}

/// Resolve a live loader instance to its process for authorized supervision.
operation Locate {
    input := {
        @required
        instance: Id
    }

    output := {
        @required
        process: Id
    }
}

/// List the contract releases this loader trusts. It admits an artifact only against these.
operation ListReleases {
    output := {
        @required
        contracts: Contracts
    }
}

/// Return the exact bundle bytes of one trusted release, or MISSING for any other contract.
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

/// Start the program with this manifest name in a fresh process, hand it the arguments through Program Run and return before it ends. The bootloader reports its result once to the DisplayManager role.
operation Launch {
    input := {
        @required
        program: Id

        @required
        arguments: Arguments
    }

    output := {
        @required
        process: Id
    }
}

/// Stop a launched program that has not ended. Any other process is MISSING.
operation Cancel {
    input := {
        @required
        process: Id
    }
}
