use crate::DENIED;
use crate::model::{Executable, Exit, Grants, ProgramKind, Reason, Start};
use crate::process::Processes;
use crate::services::{Access, Provider, Service, Services};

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
