# Interface reference

Generated from the Smithy model. A question mark marks optional members. An empty structure is shown as {}.

## os.boot#Boot · 0.4.2

Controller retained for orderly shutdown and recovery.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Deliver | operation Id, input Blob | output Blob | Hand one user action from the presentation adapter to the DisplayManager role, as one of its operations and that operation's encoded input, and return the operation's encoded output. |
| Derive | plan Blob, profile Blob, catalog Blob, bundles Artifacts, seeds Artifacts | roles Contracts, choices Choices, policy Blob | Derive what a plan leaves to its seeds: the exact contract of each role, the module of each choice, and the policy that approves what each seed declares for the roles it fills. It changes nothing and is allowed with or without a live epoch. |
| Run | budget Amount | ready Boolean | Advance the live epoch for up to budget ticks. The platform calls it whenever an event may make a thread eligible, and the result says whether work is left. |
| Shutdown | epoch Id | {} | Stop consumers before providers and release the epoch. |
| Start | plan Plan, profile Blob, policy Blob, catalog Blob, bundles Artifacts | epoch Id | Return only after every required role has exactly one ready provider. The deployment supplies the exact bytes of the profile and policy the plan names, of the catalog of trusted contract releases, and of the bundle of every release in it. |

Declared errors — Interrupted, Rejected.

## os.catalog#Catalog · 0.4.0

Read-only contract distribution through an ordinary service.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Get | contract Contract | bundle Blob | Return the exact bytes matching the trusted pin. |
| List | {} | contracts Contracts | List visible releases independently of running providers. |

Declared errors — Interrupted, Rejected.

## os.display#Display · 0.4.0

Only the display provider may write to presentation facilities.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Present | windows Windows, terminals Terminals, focused? Id | {} | Present one consistent frame in supplied back-to-front order. |

Declared errors — Interrupted, Rejected.

## os.displaymanager#DisplayManager · 0.4.3

The required desktop role that coordinates presentation. Every change it accepts is committed and then presented.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Close | key Id | {} | Close a window and its terminal, and stop the program its terminal runs. |
| Draft | key Id, input String | {} | Replace the input draft of a window's terminal. |
| Finish | process Id, code? Integer, reason? Reason, outcome? Outcome | {} | Append the result of a launched program to the transcript of the terminal that started it: its exit code, the reason it was refused or how it was interrupted. Only the bootloader calls it. A program whose window is gone changes nothing. |
| Focus | key Id | {} | Raise a window to the top and focus it, restoring it if minimized. |
| Minimize | key Id, minimized Boolean | {} | Minimize or restore a window. A minimized window loses focus. |
| Open | role Contract, terminal Boolean | key Id | Open a focused window on top for a role, with a terminal when asked, and return its fresh stable key. |
| OpenDesktop | {} | {} | Restore the session before publishing the first frame. |
| Place | key Id, x Integer, y Integer, width Amount, height Amount | {} | Move and resize a window. |
| Submit | key Id | {} | Run the input draft of a window's terminal as one command of the Program role, its first word naming the program and the rest, in order, its arguments. Append the command to the transcript, with its refusal if it could not start, clear the draft and return without waiting for the program to end. A terminal whose program still runs is BUSY. |

Declared errors — Interrupted, Rejected.

## os.files#Files · 0.4.0

The single file interface shared by every consumer.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Chdir | path Id | cwd Id | Set and return the canonical working directory of the caller. |
| Checkpoint | {} | revision Id | Retain a stable filesystem revision for a session commit. |
| List | path Id | entries Entries | List immediate children sorted by name. |
| Read | path Id | data Blob | Return a snapshot of the file contents. |
| Restore | revision Id | {} | Restore a complete revision before releasing session clients. |
| Stat | path Id | directory Boolean, size ByteCount | Inspect type and byte length. Directories report zero. |
| Write | path Id, data Blob | {} | Atomically create or replace a file in an existing directory. |

Declared errors — Interrupted, Rejected.

## os.journal#Journal · 0.4.0

One system log for failures and lifecycle observations.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Record | category Id, detail String | {} | Append an observation stamped with authenticated origin and time. |

Declared errors — Interrupted, Rejected.

## os.kernel#Kernel · 0.4.2

Privileged mechanisms for isolation, authority, communication and accounting.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Abandon | call Id | {} | Give up a call from Invoke. It is CANCELLED if the provider never received it and UNKNOWN if it did. |
| Answer | call Id, outcome Blob | {} | Complete a call from Receive with an encoded outcome. |
| Forward | call Id, process Id | {} | Pass a call to the Program role on to a fresh process, which ends with the call. |
| Grant | right Right | grant Id | Apply a policy-approved right to the exact subject in this epoch. |
| Halt | epoch Id | {} | Reclaim all remaining kernel state. |
| Initialize | epoch Id, policy Id, capacity Capacity | {} | Establish epoch state, the trusted loader context and the capacity the profile declares. |
| Invoke | provider Id, service Id, operation Id, payload Blob | call Id | Queue one of the bootloader's own calls to a provider process. |
| Link | consumer Id, provider Id, alias Id, contract Contract | {} | Connect an authorized typed import to the matching export. The provider is a process, or one of kernel, loader, platform and programs: the kernel serves the first itself, hands the second and the last to the loader through Receive, and forwards the third to the facility. |
| Receive | {} | asked? Asked | Return the next call that waits for the loader, or nothing. |
| Release | lease Id | {} | Invalidate the lease and restore capacity. |
| Reserve | process Id, resource Id, amount Amount | lease Id | Reserve capacity atomically within the process limit. |
| Retarget | from Id, to Id | {} | Move every link from one provider to its successor. BUSY while the old one holds an exclusive lease. The old one ends once its calls have drained. |
| Revoke | grant Id | {} | Invalidate the grant and dependent bindings before returning. |
| Run | budget Amount | ready Boolean | Dispatch eligible threads for up to budget ticks. It returns early when a call waits for the loader. The bootloader calls it from Boot.Run. |
| Stage | module Id, profile Id, image Blob, limits Limits, needs Needs, roles Ids | {} | Hold a verified image, its limits, needs and roles, so that Process.Spawn can start it. A module staged again replaces the earlier entry. |
| Take | call Id | outcome? Blob | Return the encoded outcome of a finished call from Invoke once, or nothing while it runs. |
| Unlink | consumer Id, alias Id | {} | Close that route and resolve outstanding calls. |

Declared errors — Interrupted, Rejected.

## os.loader#Loader · 0.4.1

Admit executable bytes, resolve roles and manage live bindings.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Activate | module Id | instance Id | Start one module and atomically publish its declared ready exports. |
| Cancel | process Id | {} | Stop a launched program that has not ended. Any other process is MISSING. |
| Deactivate | instance Id | {} | Withdraw, drain and stop when no required users remain. |
| GetRelease | contract Contract | bundle Blob | Return the exact bundle bytes of one trusted release, or MISSING for any other contract. |
| Inspect | artifact Blob | module Id, manifest Manifest | Validate the supplied bytes without retaining or running them. |
| Launch | program Id, arguments Arguments | process Id | Start the program with this manifest name in a fresh process, hand it the arguments through Program Run and return before it ends. The bootloader reports its result once to the DisplayManager role. |
| ListReleases | {} | contracts Contracts | List the contract releases this loader trusts. It admits an artifact only against these. |
| Load | artifact Blob | module Id | Stage verified bytes for this epoch without execution or grants. |
| Locate | instance Id | process Id | Resolve a live loader instance to its process for authorized supervision. |
| Replace | instance Id, artifact Blob | replacement Id | Switch compatible providers at one publication boundary. |
| Require | role Contract | instance Id | Select or start a provider of this exact role. |
| Unload | module Id | {} | Release inactive staged bytes. |

Declared errors — Interrupted, Rejected.

## os.packages#Packages · 0.4.0

Optional package manager implemented as an ordinary module.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Describe | module Id | manifest Manifest | Read an installed manifest. |
| Install | artifact Blob | module Id | Retain a verified complete artifact without execution. |
| ListInstalled | {} | modules Ids | Return installed IDs in lexical order. |
| Remove | module Id | {} | Release the inactive installation and unreferenced contents. |
| Start | module Id | instance Id | Stage from retained bytes and request activation. |

Declared errors — Interrupted, Rejected.

## os.platform#Platform · 0.4.1

Host facilities used by trusted system components only.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Access | facility Id, operation Id, payload Blob | payload Blob | Perform one operation of a facility for the kernel and return its encoded outcome. Only the kernel calls it, for a process whose link names the facility. |
| Discard | domain Id | {} | Reclaim the stopped domain and its leases. |
| Dispatch | domain Id, thread Id, budget Amount | cause Cause, exitCode? Integer | Run until a trap, yield, exit, fault or budget expiry. |
| Interrupt | domain Id | {} | Recover control even if the program refuses to yield. |
| Now | {} | tick Tick | Read monotonic time in profile units. |
| Prepare | profile Id, image Blob | domain Id | Reserve a stopped private domain for one process. |
| Probe | {} | profiles Ids, facilities Ids, bounds Bounds | Report supported execution profiles and named facilities. |
| Receive | domain Id, thread Id | alias? Id, operation? Id, payload Blob | Read what a thread left at its last return: after TRAP the invocation it submitted, after EXIT its encoded result. |
| Transfer | domain Id, thread Id, entry? Id, payload Blob | {} | Hand a stopped thread its entry and encoded arguments, or a trapped thread the encoded outcome of its invocation. |

Declared errors — Interrupted, Rejected.

## os.presentation#Presentation · 0.4.1

The presentation facility. The platform provides it, and policy names the roles that may use it.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Show | windows Windows, terminals Terminals, focused? Id | {} | Replace what the user sees with one complete frame, in supplied back-to-front order. |

Declared errors — Interrupted, Rejected.

## os.process#Process · 0.4.2

The single process interface for the loader, utilities and authorized programs.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| ForkThread | process Id, entry Id | thread Id | Create a suspended thread at a declared local entry. |
| Inspect | target Id | state State | Return the current lifecycle state. |
| Kill | process Id | {} | Stop all threads and reclaim process-owned resources. |
| Origin | {} | process Id, tick Amount, roles Ids | Return the process whose call the current thread handles, the roles the loader bound that process to, and the tick the kernel accepted it. A thread that handles no call is MISSING. |
| Resume | target Id | {} | Remove the applicable suspension without satisfying outstanding waits. |
| Spawn | module Id | process Id, thread Id | Create a stopped process for a validated staged module under loader authority, and return it with its initial thread. The process can accept calls once that thread is WAITING. |
| Suspend | target Id | {} | Preserve continuation and prevent scheduling. |
| Wait | process Id | end End, code? Integer | Wait for termination and read the retained exit status. |
| Yield | {} | {} | Relinquish the current thread's turn. |

Declared errors — Interrupted, Rejected.

## os.program#Program · 0.4.1

Optional typed command entry for utilities and applications.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Run | program Id, arguments Arguments | code Integer | Run one command of the program with this manifest name and return its exit status. |

Declared errors — Interrupted, Rejected.

## os.session#Session · 0.4.1

The desktop profile owns exactly one committed session.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Restore | {} | snapshot? Snapshot | Return the last committed revision or an empty result on first use. |
| Save | snapshot Snapshot | revision Id | Commit a complete revision and the matching file checkpoint, and return the committed revision. A snapshot names the revision it was made from. One that is no longer the last committed is CONFLICT, and an empty one replaces whatever is committed. |

Declared errors — Interrupted, Rejected.

## os.storage#Storage · 0.4.1

The durable storage facility. The platform provides it, and policy names the roles that may use it.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Get | key Id | data? Blob | Return the bytes last put under a key, or nothing if none were. |
| Put | key Id, data Blob | {} | Durably replace the bytes under a key. A reload observes all of them or the previous bytes. |

Declared errors — Interrupted, Rejected.

## os.supervisor#Supervisor · 0.4.1

Ordinary service that observes progress and requests controlled recovery.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Investigate | {} | {} | Investigate every watch whose deadline the call's accepted tick has reached: inspect the target, stop a live one, confirm its end, require its role again within the restart bound and report it once to the system journal. |
| Progress | watch Id | {} | Renew the calling target’s progress deadline. |
| Unwatch | watch Id | {} | End observation. |
| Watch | process Id, interval Amount, role? Contract | watch Id | Begin monitoring the authorized target. The deadline is interval ticks after the kernel accepted the call. A role the target serves is required again after the target is stopped and cleaned up. |

Declared errors — Interrupted, Rejected.

## Shared shapes

| Name | Definition |
|---|---|
| Amount | long min 1 |
| Arguments | list of String |
| Artifacts | list of Blob |
| Bounds | ticksPerSecond Amount, interruptTicks Amount, transitionTicks Amount, maxPayloadBytes Amount, limits Limits |
| ByteCount | long min 0 |
| Cause | YIELD, TRAP, EXPIRED, EXIT, FAULT |
| Choice | role Contract, artifact Id |
| Choices | list of Choice |
| Contract | service Id, version Id, pin Id |
| Contracts | list of Contract |
| End | EXITED, KILLED, FAULTED |
| Entries | list of FileEntry |
| FileEntry | name Id, directory Boolean |
| Id | string min 1 |
| Ids | list of Id |
| Import | alias Id, contract Contract, optional Boolean |
| Imports | list of Import |
| Interrupted | outcome Outcome |
| Limits | memoryBytes Amount, threads Amount, outstandingCalls Amount |
| Manifest | name Id, version Id, profile Id, imagePin Id, imports Imports, exports Contracts, needs Needs, limits Limits |
| Need | target Id, action Id |
| Needs | list of Need |
| Outcome | FAILED, UNKNOWN, CANCELLED |
| Plan | profile Id, roles Contracts, choices Choices, seeds Artifacts, policy Id |
| Reason | INVALID, DENIED, MISSING, CONFLICT, UNSUPPORTED, EXHAUSTED, BUSY, CLOSED, TIMEOUT |
| Rejected | reason Reason |
| Right | subject Id, target Id, action Id |
| Snapshot | revision Id, filesRevision Id, windows Windows, terminals Terminals, focused? Id |
| State | SUSPENDED, READY, RUNNING, WAITING, ACTIVE, TERMINATED |
| Terminal | windowKey Id, cwd Id, transcript String, input String |
| Terminals | list of Terminal |
| Tick | long min 0 |
| Window | key Id, role Contract, x Integer, y Integer, width Amount, height Amount, minimized Boolean |
| Windows | list of Window |
