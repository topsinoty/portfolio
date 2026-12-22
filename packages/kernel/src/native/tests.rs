use crate::DENIED;
use crate::Machine;
use crate::contract::{Effect, EventKind, Message};
use crate::model::{Executable, Exit, Grants, ProgramKind, Reason, Start};
use crate::process::Processes;
use crate::services::{Access, Provider, Service, Services};
use topsi_core::Package;
use topsi_core::system::{DirectoryEntry, Kind};

fn app() -> Executable {
    Executable {
        name: "test".into(),
        package: "demo".into(),
        version: "1".into(),
        kind: ProgramKind::Window,
        memory: None,
    }
}

fn start(caller: u32) -> Start {
    Start {
        caller,
        window: None,
        cwd: "/".into(),
        started_at: 0.0,
        args: vec![],
        grants: Grants {
            can_spawn: true,
            uses: Some(vec!["device@1".into()]),
            ..Grants::default()
        },
    }
}

#[test]
fn an_untrusted_window_cannot_spawn_or_collect_another_windows_exit() {
    let mut processes = Processes::new("1".into(), 0.0);
    let visitor = processes.spawn(app(), start(1)).unwrap();
    assert_eq!(processes.spawn(app(), start(visitor)), Err(DENIED));
    let pid = processes.spawn(app(), start(1)).unwrap();
    assert_eq!(processes.can_kill(visitor, pid), Err(DENIED));
    let exit = Exit {
        pid,
        reason: Reason::Exit,
        code: 13,
    };
    processes.stop(exit).unwrap();
    processes.complete(pid).unwrap();
    assert_eq!(processes.wait(visitor, pid).unwrap_err(), DENIED);
    assert_eq!(processes.wait(1, pid).unwrap().unwrap().code, 13);
}

#[test]
fn startup_timeout_only_applies_while_a_process_is_starting() {
    let mut processes = Processes::new("1".into(), 0.0);
    let pid = processes.spawn(app(), start(1)).unwrap();
    assert!(processes.timed_out(pid));
    assert!(processes.ready(pid));
    assert!(!processes.timed_out(pid));
}

#[test]
fn consent_prompt_reason_is_bounded_by_the_kernel_contract() {
    let mut machine = Machine::new("/home/visitor".into(), "1".into(), 0.0);
    let spawned = machine
        .step(Message::Spawn {
            executable: app(),
            start: start(1),
            now: 1.0,
        })
        .unwrap();
    let [Effect::Spawned { details }] = spawned.as_slice() else {
        panic!();
    };
    machine
        .step(Message::Provide {
            owner: 1,
            provider: Provider {
                name: "device@1".into(),
                version: "1".into(),
                provider: "browser".into(),
                access: Access::Ask,
                exclusive: false,
                device: Some("example".into()),
            },
        })
        .unwrap();
    let reason = format!("{}é", "x".repeat(240));
    let reserved = machine
        .step(Message::Reserve {
            pid: details.pid,
            name: "device@1".into(),
            reason,
            focused: true,
            activated: true,
        })
        .unwrap();
    let [
        Effect::Reserved {
            reason: bounded, ..
        },
    ] = reserved.as_slice()
    else {
        panic!();
    };
    assert_eq!(bounded.chars().count(), 240);
    assert_eq!(bounded, &"x".repeat(240));
}

#[test]
fn child_mounts_merge_as_directories_and_use_core_name_order() {
    let entries = vec![
        DirectoryEntry {
            name: "mount".into(),
            kind: Kind::File,
            size: 12,
        },
        DirectoryEntry {
            name: "zeta".into(),
            kind: Kind::File,
            size: 8,
        },
    ];
    let mounts = vec![
        "/home".into(),
        "/home/mount".into(),
        "/home/a/child".into(),
        "/home2/not-a-child".into(),
    ];
    let children = crate::paths::child_mounts("/home", entries, &mounts);
    assert_eq!(
        children,
        vec![
            DirectoryEntry {
                name: "a".into(),
                kind: Kind::Directory,
                size: 0,
            },
            DirectoryEntry {
                name: "mount".into(),
                kind: Kind::Directory,
                size: 0,
            },
            DirectoryEntry {
                name: "zeta".into(),
                kind: Kind::File,
                size: 8,
            },
        ]
    );
}

#[test]
fn event_sequence_is_owned_and_saved_by_the_kernel_package() {
    let mut machine = Machine::new("/home/visitor".into(), "1".into(), 0.0);
    let effects = machine
        .step(Message::Event {
            kind: EventKind::Starting,
            pid: 3,
            result: None,
        })
        .unwrap();
    assert!(
        matches!(effects.as_slice(), [Effect::Event { event }] if event.sequence == 1 && event.pid == 3)
    );
    let mut restored = Machine::restore(machine.save()).unwrap();
    assert!(matches!(
        restored.step(Message::Sequence).unwrap().as_slice(),
        [Effect::Sequence { value: 1 }]
    ));
}

#[test]
fn generated_files_are_kernel_records_with_canonical_content() {
    let machine = Machine::new("/home/visitor".into(), "1".into(), 0.0);
    let (files, directories) =
        crate::virtual_files::collect(&machine, &["system line".into()], &["boot line".into()])
            .unwrap();
    let find = |path: &str| {
        files
            .iter()
            .find(|file| file.path == path)
            .map(|file| String::from_utf8_lossy(&file.bytes).to_string())
    };
    assert_eq!(find("/proc/1/cmdline"), Some("kernel".into()));
    assert_eq!(
        find("/proc/1/caps"),
        Some(r#"{"handles":[],"timers":0}"#.into())
    );
    assert_eq!(find("/var/log/system.log"), Some("system line".into()));
    assert_eq!(find("/var/log/boot.log"), Some("boot line".into()));
    assert_eq!(find("/dev/null"), Some(String::new()));
    assert_eq!(directories, vec!["/sys/interfaces", "/proc"]);
}

#[test]
fn mount_records_are_assembled_by_the_kernel_from_backend_facts() {
    let mounts = crate::mount_list::collect(
        "/home/visitor".into(),
        "memory".into(),
        false,
        vec![crate::mount_list::CustomMount {
            path: "/mnt/data".into(),
            backend: "opfs".into(),
            read_only: true,
        }],
        vec!["/proc".into(), "/var/log".into()],
    );
    assert_eq!(mounts[0].source, "release + memory");
    assert!(mounts[0].writable);
    assert!(mounts[0].exportable);
    assert_eq!(mounts[1].path, "/home/visitor");
    assert_eq!(mounts[3].source, "kernel");
    assert_eq!(mounts[4].source, "tab");
    assert!(!mounts[5].writable);
}

#[test]
fn one_filesystem_commit_resolves_every_write_path_in_the_same_mount() {
    let mut machine = Machine::new("/home/visitor".into(), "1".into(), 0.0);
    let mut process_start = start(1);
    process_start.grants.write = vec!["/".into()];
    let spawned = machine
        .step(Message::Spawn {
            executable: app(),
            start: process_start,
            now: 1.0,
        })
        .unwrap();
    let [Effect::Spawned { details }] = spawned.as_slice() else {
        panic!();
    };
    assert_eq!(
        machine.resolve_edits(details.pid, &["/tmp/a".into(), "/tmp/b".into()]),
        Ok(String::new())
    );
}

#[test]
fn a_pending_prompt_reserves_an_exclusive_device_before_the_browser_responds() {
    let mut processes = Processes::new("1".into(), 0.0);
    let pid = processes.spawn(app(), start(1)).unwrap();
    let task = processes.live(pid).unwrap();
    let mut services = Services::default();
    let name = "device@1".to_string();
    let provider = Provider {
        name: name.clone(),
        version: "1".into(),
        provider: "browser".into(),
        access: Access::Ask,
        exclusive: true,
        device: Some("example".into()),
    };
    services
        .registry
        .insert(name.clone(), Service { provider, owner: 1 });
    services.reserve(task, name.clone(), true, true).unwrap();
    assert_eq!(services.reserve(task, name, true, true), Err("BUSY"));
    assert!(services.snapshot().next().unwrap().pids.is_empty());
}
