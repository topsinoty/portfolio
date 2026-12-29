$version: "2"

namespace os.types

@length(min: 1)
string Id

/// The pin of a module's exact manifest bytes.
@length(min: 1)
string ModuleId

/// One activation of a module by the loader.
@length(min: 1)
string InstanceId

/// One process of the live epoch.
@length(min: 1)
string ProcessId

/// One thread of the live epoch.
@length(min: 1)
string ThreadId

@range(min: 1)
long Amount

list Ids {
    member: Id
}

structure Contract {
    @required
    service: Id

    @required
    version: Id

    @required
    pin: Id
}

list Contracts {
    member: Contract
}

structure Import {
    @required
    alias: Id

    @required
    contract: Contract

    @required
    optional: Boolean
}

list Imports {
    member: Import
}

structure Manifest {
    @required
    name: Id

    @required
    version: Id

    @required
    profile: Id

    @required
    imagePin: Id

    @required
    imports: Imports

    @required
    exports: Contracts

    @required
    needs: Needs

    @required
    limits: Limits
}

enum Reason {
    INVALID
    DENIED
    MISSING
    CONFLICT
    UNSUPPORTED
    EXHAUSTED
    BUSY
    CLOSED
    TIMEOUT
}

@error("client")
structure Rejected {
    @required
    reason: Reason
}

enum Outcome {
    FAILED
    UNKNOWN
    CANCELLED
}

@error("server")
structure Interrupted {
    @required
    outcome: Outcome
}

/// Resource or interface target and the exact operation requested.
structure Need {
    @required
    target: Id

    @required
    action: Id
}

list Needs {
    member: Need
}

structure Limits {
    @required
    memoryBytes: Amount

    @required
    threads: Amount

    @required
    outstandingCalls: Amount
}

list Arguments {
    member: String
}

/// Approval for the providers of one role, named by its service, to perform one action on one target.
structure Rule {
    @required
    role: Id

    @required
    target: Id

    @required
    action: Id
}

list Rules {
    member: Rule
}
