use crate::contract::{Config, Message};
use crate::effect::Effect;
use crate::wit;
use topsi_core::wit::types;

fn info(value: Option<types::FileInfo>) -> Option<topsi_core::system::FileInfo> {
    value.map(Into::into)
}

pub fn config(value: wit::Config) -> Config {
    Config {
        layout: crate::layout::LayoutConfig {
            root: value.layout.root,
            config_dir: value.layout.config_dir,
            state_dir: value.layout.state_dir,
            apps_dir: value.layout.apps_dir,
            user: value.layout.user,
        },
        version: value.version,
        now: value.now,
    }
}

pub fn message(value: wit::Message) -> Message {
    use wit::Message as W;
    match value {
        W::Available => Message::Available,
        W::Layout => Message::Layout,
        W::Journal(line) => Message::Journal { line },
        W::Spawn(spawn) => Message::Spawn {
            executable: spawn.executable.into(),
            start: spawn.start.into(),
            now: spawn.now,
        },
        W::Ps => Message::Ps,
        W::Ready(pid) => Message::Ready { pid },
        W::Timeout(pid) => Message::Timeout { pid },
        W::WatchPolicy(wit::WatchSource { source, name }) => Message::WatchPolicy { source, name },
        W::Event(event) => Message::Event {
            kind: event.kind.into(),
            pid: event.pid,
            result: event.result.map(Into::into),
        },
        W::Sequence => Message::Sequence,
        W::Kill(wit::Kill { caller, pid }) => Message::Kill { caller, pid },
        W::Stop(stop) => Message::Stop {
            pid: stop.pid,
            reason: stop.reason.into(),
            code: stop.code,
        },
        W::Wait(wit::Wait { caller, pid }) => Message::Wait { caller, pid },
        W::Pipe(wit::Pipe { caller, pid }) => Message::Pipe { caller, pid },
        W::Complete(pid) => Message::Complete { pid },
        W::Forget(pid) => Message::Forget { pid },
        W::Timers(wit::Timers { pid, count }) => Message::Timers { pid, count },
        W::Measure(wit::Measure { pid, bytes }) => Message::Measure { pid, bytes },
        W::Cwd(pid) => Message::Cwd { pid },
        W::Locate(wit::Locate { pid, path }) => Message::Locate { pid, path },
        W::Chdir(chdir) => Message::Chdir {
            pid: chdir.pid,
            path: chdir.path,
            info: info(chdir.info),
        },
        W::Register(name) => Message::Register { name },
        W::Unregister(name) => Message::Unregister { name },
        W::Generated => Message::Generated,
        W::Mount(path) => Message::Mount { path },
        W::Visible(wit::Visible { pid, path }) => Message::Visible { pid, path },
        W::Resolve(wit::Resolve { pid, path, write }) => Message::Resolve { pid, path, write },
        W::Provide(provide) => Message::Provide {
            provider: provide.provider.into(),
            owner: provide.owner,
        },
        W::Withdraw(name) => Message::Withdraw { name },
        W::Release(pid) => Message::Release { pid },
        W::Reserve(reserve) => Message::Reserve {
            pid: reserve.pid,
            name: reserve.name,
            reason: reserve.reason,
            focused: reserve.focused,
            activated: reserve.activated,
        },
        W::Deny(id) => Message::Deny { id },
        W::Confirm(wit::Confirm {
            id,
            allowed,
            focused,
        }) => Message::Confirm {
            id,
            allowed,
            focused,
        },
        W::Activate(id) => Message::Activate { id },
        W::Valid(id) => Message::Valid { id },
        W::Close(id) => Message::Close { id },
        W::Stat(stat) => Message::Stat {
            path: stat.path,
            info: info(stat.info),
        },
        W::List(list) => Message::List {
            path: list.path,
            entries: list.entries.into_iter().map(Into::into).collect(),
        },
        W::VirtualFiles => Message::VirtualFiles,
        W::Snapshot(snapshot) => Message::Snapshot {
            root_backend: snapshot.root_backend,
            root_read_only: snapshot.root_read_only,
            custom: snapshot.custom.into_iter().map(Into::into).collect(),
        },
        W::ResolveEdits(resolve) => Message::ResolveEdits {
            pid: resolve.pid,
            edits: resolve.edits.into_iter().map(Into::into).collect(),
        },
    }
}

pub fn effect(value: Effect) -> wit::Effect {
    use wit::Effect as W;
    match value {
        Effect::Available => W::Available,
        Effect::Layout { layout } => W::Layout(layout.into()),
        Effect::Journaled { sequence } => W::Journaled(sequence),
        Effect::Spawned { details } => W::Spawned(details.into()),
        Effect::Processes { items } => W::Processes(items.into_iter().map(Into::into).collect()),
        Effect::Ready { changed } => W::Ready(changed),
        Effect::TimedOut { timed_out } => W::TimedOut(timed_out),
        Effect::WatchPolicy { policy } => W::WatchPolicy(policy.into()),
        Effect::Event { event } => W::Event(event.into()),
        Effect::Sequence { value } => W::Sequence(value),
        Effect::Killed => W::Killed,
        Effect::Stopped { outcome, children } => W::Stopped(wit::Stopped {
            outcome: outcome.into(),
            children,
        }),
        Effect::Waited { outcome } => W::Waited(outcome.map(Into::into)),
        Effect::Piped { allowed } => W::Piped(allowed),
        Effect::Completed { retain } => W::Completed(retain),
        Effect::Forgotten => W::Forgotten,
        Effect::Timers => W::Timers,
        Effect::Measured => W::Measured,
        Effect::Cwd { path } => W::Cwd(path),
        Effect::Located { path } => W::Located(path),
        Effect::ChangedDirectory => W::ChangedDirectory,
        Effect::Registered => W::Registered,
        Effect::Unregistered => W::Unregistered,
        Effect::Generated { paths } => W::Generated(paths),
        Effect::Mounted { path } => W::Mounted(path),
        Effect::Visible { visible } => W::Visible(visible),
        Effect::Resolved { target } => W::Resolved(target.into()),
        Effect::Provided => W::Provided,
        Effect::Revoked { names, handles } => W::Revoked(wit::Revoked { names, handles }),
        Effect::Reserved { id, reason, ask } => W::Reserved(wit::Reserved { id, reason, ask }),
        Effect::Denied => W::Denied,
        Effect::Confirmed => W::Confirmed,
        Effect::Activated => W::Activated,
        Effect::Valid { valid } => W::Valid(valid),
        Effect::Closed => W::Closed,
        Effect::Info { info } => W::Info(info.map(Into::into)),
        Effect::Entries { entries } => W::Entries(entries.into_iter().map(Into::into).collect()),
        Effect::VirtualFiles { files, directories } => W::VirtualFiles(wit::VirtualFiles {
            files: files.into_iter().map(Into::into).collect(),
            directories,
        }),
        Effect::Snapshot { state } => W::Snapshot(state.into()),
        Effect::ResolvedEdits { prefix, edits } => W::ResolvedEdits(wit::ResolvedEdits {
            prefix,
            edits: edits.into_iter().map(Into::into).collect(),
        }),
    }
}
