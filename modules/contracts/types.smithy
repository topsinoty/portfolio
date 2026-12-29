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

@range(min: 0)
long Tick

@range(min: 1)
long Amount

list Ids {
    member: Id
}

list ModuleIds {
    member: ModuleId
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

/// A contract the loader trusts, the name its interface has in a component, and its exact bundle bytes, which the pin identifies.
structure Release {
    @required
    contract: Contract

    @required
    interface: Id

    @required
    bundle: Blob
}

list Releases {
    member: Release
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

/// Permission for the providers of one role to be linked to one platform service.
structure Facility {
    @required
    service: Id

    @required
    role: Id
}

list Facilities {
    member: Facility
}

/// What the deployment approves. It grants nothing that it does not list.
structure Policy {
    @required
    id: Id

    @required
    approve: Rules

    @required
    facilities: Facilities
}

/// The module that supplies one role.
structure Choice {
    @required
    role: Contract

    @required
    module: ModuleId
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
    subject: ProcessId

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
