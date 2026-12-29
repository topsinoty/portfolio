$version: "2"

namespace os.types

@length(min: 1)
string Id

@range(min: 0)
long Tick

@range(min: 1)
long Amount

list Ids {
    member: Id
}

list Artifacts {
    member: Blob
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

structure Choice {
    @required
    role: Contract

    @required
    artifact: Id
}

list Choices {
    member: Choice
}

structure Plan {
    @required
    profile: Id

    @required
    roles: Contracts

    @required
    choices: Choices

    @required
    seeds: Artifacts

    @required
    policy: Id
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

structure Right {
    @required
    subject: Id

    @required
    target: Id

    @required
    action: Id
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

enum State {
    SUSPENDED
    READY
    RUNNING
    WAITING
    ACTIVE
    TERMINATED
}

enum Cause {
    YIELD
    TRAP
    EXPIRED
    EXIT
    FAULT
}

enum End {
    EXITED
    KILLED
    FAULTED
}

structure Limits {
    @required
    memoryBytes: Amount

    @required
    threads: Amount

    @required
    outstandingCalls: Amount
}

structure Bounds {
    @required
    ticksPerSecond: Amount

    @required
    interruptTicks: Amount

    @required
    transitionTicks: Amount

    @required
    maxPayloadBytes: Amount

    @required
    limits: Limits
}

list Arguments {
    member: String
}
