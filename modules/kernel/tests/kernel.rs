mod support;

use os_contracts::os::types::types::{Contract, Right};
use os_kernel::{Caller, Cause, End, Kernel, PLATFORM, State, Turn};
use support::{Fake, booted, reason, spawn};

fn epoch(kernel: &mut Kernel) -> &mut os_kernel::Epoch {
    kernel.epoch().unwrap_or_else(|_| std::process::abort())
}

fn drain(kernel: &mut Kernel, platform: &mut Fake) {
    while epoch(kernel)
        .turn(platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
}

fn contract() -> Contract {
    Contract {
        service: "demo#Echo".into(),
        version: "1".into(),
        pin: "sha256:0".into(),
    }
}

#[test]
fn k01_spawn_creates_fresh_identities_that_do_not_run_early() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let first = spawn(&mut kernel, &mut platform);
    let second = spawn(&mut kernel, &mut platform);
    assert_ne!(first, second);
    drain(&mut kernel, &mut platform);
    assert!(platform.dispatched.is_empty());
    assert_eq!(epoch(&mut kernel).inspect(&first), Ok(State::Suspended));
    assert_eq!(
        reason(epoch(&mut kernel).spawn(
            &Caller::Process(first),
            &os_kernel::Staged {
                module: "m",
                profile: "p",
                image: b"",
                limits: support::limits(),
                needs: &[]
            },
            &mut platform
        )),
        "Denied"
    );
}

#[test]
fn k02_fork_thread_obeys_the_owner_limit_including_its_initial_thread() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let process = spawn(&mut kernel, &mut platform);
    let caller = Caller::Process(process.clone());
    assert!(
        epoch(&mut kernel)
            .fork_thread(&caller, &process, "work", b"{}", &mut platform)
            .is_ok()
    );
    assert!(
        epoch(&mut kernel)
            .fork_thread(&caller, &process, "work", b"{}", &mut platform)
            .is_ok()
    );
    assert_eq!(
        reason(epoch(&mut kernel).fork_thread(&caller, &process, "work", b"{}", &mut platform)),
        "Exhausted"
    );
}

#[test]
fn k04_child_suspension_survives_parent_resume() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let process = spawn(&mut kernel, &mut platform);
    let caller = Caller::Process(process.clone());
    let thread = epoch(&mut kernel)
        .fork_thread(&Caller::Loader, &process, "work", b"{}", &mut platform)
        .unwrap_or_default();
    assert_eq!(epoch(&mut kernel).suspend(&caller, &thread), Ok(()));
    assert_eq!(epoch(&mut kernel).suspend(&caller, &thread), Ok(()));
    assert_eq!(epoch(&mut kernel).resume(&Caller::Loader, &process), Ok(()));
    assert_eq!(epoch(&mut kernel).inspect(&thread), Ok(State::Suspended));
    assert_eq!(epoch(&mut kernel).resume(&caller, &thread), Ok(()));
    assert_eq!(epoch(&mut kernel).inspect(&thread), Ok(State::Ready));
}

#[test]
fn k05_k06_k07_wait_reports_one_retained_outcome_and_a_killed_target_is_closed() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let process = spawn(&mut kernel, &mut platform);
    assert_eq!(
        reason(epoch(&mut kernel).wait(&Caller::Process(process.clone()), &process)),
        "Conflict"
    );
    assert_eq!(
        epoch(&mut kernel).kill(&Caller::Loader, &process, &mut platform),
        Ok(())
    );
    assert_eq!(
        epoch(&mut kernel).wait(&Caller::Loader, &process),
        Ok(Some((End::Killed, None)))
    );
    assert_eq!(
        epoch(&mut kernel).wait(&Caller::Loader, &process),
        Ok(Some((End::Killed, None)))
    );
    assert_eq!(
        reason(epoch(&mut kernel).resume(&Caller::Loader, &process)),
        "Closed"
    );
    assert_eq!(platform.discarded, vec!["domain-1".to_owned()]);
}

#[test]
fn i03_a_module_cannot_grant_itself_and_no_grant_exceeds_declared_needs() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let process = spawn(&mut kernel, &mut platform);
    let right = |target: &str, action: &str| Right {
        subject: process.clone(),
        target: target.into(),
        action: action.into(),
    };
    let caller = Caller::Process(process.clone());
    assert_eq!(
        reason(epoch(&mut kernel).grant(&caller, right("demo#Echo", "Say"))),
        "Denied"
    );
    assert_eq!(
        reason(epoch(&mut kernel).grant(&Caller::Loader, right("demo#Echo", "Delete"))),
        "Denied"
    );
    assert_eq!(
        reason(epoch(&mut kernel).grant(&Caller::Loader, right("os.files#Files", "Read"))),
        "Denied"
    );
    assert!(
        epoch(&mut kernel)
            .grant(&Caller::Loader, right("demo#Echo", "Say"))
            .is_ok()
    );
    assert_eq!(epoch(&mut kernel).grants.len(), 1);
}

fn linked(kernel: &mut Kernel, platform: &mut Fake) -> (String, String, String) {
    let consumer = spawn(kernel, platform);
    let provider = spawn(kernel, platform);
    let right = Right {
        subject: consumer.clone(),
        target: "demo#Echo".into(),
        action: "Say".into(),
    };
    let grant = epoch(kernel)
        .grant(&Caller::Loader, right)
        .unwrap_or_default();
    assert_eq!(
        epoch(kernel).link(&Caller::Loader, &consumer, &provider, "echo", contract()),
        Ok(())
    );
    for process in [&consumer, &provider] {
        assert_eq!(epoch(kernel).resume(&Caller::Loader, process), Ok(()));
    }
    (consumer, provider, grant)
}

#[test]
fn i04_q01_a_granted_operation_reaches_the_provider_and_a_sibling_does_not() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let (consumer, _, _) = linked(&mut kernel, &mut platform);
    let initial = epoch(&mut kernel)
        .processes
        .get(&consumer)
        .and_then(|process| process.threads.first().cloned())
        .unwrap_or_default();
    platform.script.insert(
        initial.clone(),
        [(Cause::Trap, None), (Cause::Trap, None)].into(),
    );
    platform.traps.insert(
        initial.clone(),
        [
            ("echo".into(), "Shout".into(), b"{}".to_vec()),
            ("echo".into(), "Say".into(), b"{}".to_vec()),
        ]
        .into(),
    );
    drain(&mut kernel, &mut platform);
    let answers: Vec<_> = platform
        .transfers
        .iter()
        .filter(|(thread, entry, _)| *thread == initial && entry.is_none())
        .map(|(_, _, payload)| String::from_utf8_lossy(payload).into_owned())
        .collect();
    assert_eq!(
        answers,
        vec![
            "{\"err\":{\"rejected\":{\"reason\":\"DENIED\"}}}".to_owned(),
            "{\"ok\":null}".to_owned()
        ]
    );
    assert!(
        platform
            .transfers
            .iter()
            .any(|(_, entry, _)| entry.as_deref() == Some("demo#Say"))
    );
}

#[test]
fn i05_revoke_closes_the_link_before_it_returns() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let (consumer, _, grant) = linked(&mut kernel, &mut platform);
    assert_eq!(
        epoch(&mut kernel).revoke(&Caller::Loader, &grant, &mut platform),
        Ok(())
    );
    assert!(
        !epoch(&mut kernel)
            .links
            .contains_key(&(consumer, "echo".to_owned()))
    );
}

#[test]
fn q03_an_oversized_payload_is_rejected_before_any_effect() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let (consumer, _, _) = linked(&mut kernel, &mut platform);
    let initial = epoch(&mut kernel)
        .processes
        .get(&consumer)
        .and_then(|process| process.threads.first().cloned())
        .unwrap_or_default();
    platform
        .script
        .insert(initial.clone(), [(Cause::Trap, None)].into());
    platform.traps.insert(
        initial,
        [("echo".into(), "Say".into(), vec![b'x'; 65])].into(),
    );
    drain(&mut kernel, &mut platform);
    assert!(
        !platform
            .transfers
            .iter()
            .any(|(_, entry, _)| entry.is_some())
    );
    assert!(
        platform
            .transfers
            .iter()
            .any(|(_, _, payload)| payload.ends_with(b"\"EXHAUSTED\"}}}"))
    );
}

#[test]
fn q06_calls_to_a_faulted_provider_end_unknown_after_delivery() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let (consumer, provider, _) = linked(&mut kernel, &mut platform);
    let initial = epoch(&mut kernel)
        .processes
        .get(&consumer)
        .and_then(|process| process.threads.first().cloned())
        .unwrap_or_default();
    platform
        .script
        .insert(initial.clone(), [(Cause::Trap, None)].into());
    platform.traps.insert(
        initial,
        [("echo".into(), "Say".into(), b"{}".to_vec())].into(),
    );
    let handler = "e1:thread:6".to_owned();
    platform
        .script
        .insert(handler, [(Cause::Fault, None)].into());
    drain(&mut kernel, &mut platform);
    assert_eq!(
        epoch(&mut kernel).wait(&Caller::Loader, &provider),
        Ok(Some((End::Faulted, None)))
    );
    assert!(
        platform
            .transfers
            .iter()
            .any(|(_, _, payload)| payload.ends_with(b"\"UNKNOWN\"}}}"))
    );
}

#[test]
fn r01_r02_reservations_never_overcommit_and_a_lease_releases_once() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let first = spawn(&mut kernel, &mut platform);
    let second = spawn(&mut kernel, &mut platform);
    assert!(
        epoch(&mut kernel)
            .reserve(&Caller::Loader, &first, "memory", 1000)
            .is_ok()
    );
    assert_eq!(
        reason(epoch(&mut kernel).reserve(&Caller::Loader, &second, "memory", 600)),
        "Exhausted"
    );
    let lease = epoch(&mut kernel)
        .reserve(&Caller::Loader, &first, "display", 1)
        .unwrap_or_default();
    assert_eq!(
        reason(epoch(&mut kernel).reserve(&Caller::Loader, &second, "display", 1)),
        "Busy"
    );
    assert_eq!(
        epoch(&mut kernel).release_lease(&Caller::Loader, &lease),
        Ok(())
    );
    assert_eq!(
        reason(epoch(&mut kernel).release_lease(&Caller::Loader, &lease)),
        "Closed"
    );
    assert!(
        epoch(&mut kernel)
            .reserve(&Caller::Loader, &second, "display", 1)
            .is_ok()
    );
}

fn screen() -> Contract {
    Contract {
        service: "demo#Screen".into(),
        version: "1".into(),
        pin: "sha256:0".into(),
    }
}

#[test]
fn s12_a_linked_and_granted_call_reaches_the_facility_and_an_ungranted_one_does_not() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let driver = spawn(&mut kernel, &mut platform);
    let right = Right {
        subject: driver.clone(),
        target: "demo#Screen".into(),
        action: "Show".into(),
    };
    assert!(epoch(&mut kernel).grant(&Caller::Loader, right).is_ok());
    assert_eq!(
        epoch(&mut kernel).link(&Caller::Loader, &driver, PLATFORM, "screen", screen()),
        Ok(())
    );
    assert_eq!(epoch(&mut kernel).resume(&Caller::Loader, &driver), Ok(()));
    let initial = epoch(&mut kernel)
        .processes
        .get(&driver)
        .and_then(|process| process.threads.first().cloned())
        .unwrap_or_default();
    platform.script.insert(
        initial.clone(),
        [(Cause::Trap, None), (Cause::Trap, None)].into(),
    );
    let calls = [
        ("screen".into(), "Show".into(), b"{\"windows\":[]}".to_vec()),
        ("screen".into(), "Clear".into(), b"{}".to_vec()),
    ];
    platform.traps.insert(initial, calls.into());
    while epoch(&mut kernel)
        .turn(&mut platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
    assert_eq!(
        platform.accessed,
        vec![(
            "demo#Screen".to_owned(),
            "Show".to_owned(),
            b"{\"windows\":[]}".to_vec()
        )]
    );
    assert!(
        platform
            .transfers
            .iter()
            .any(|(_, _, payload)| payload.ends_with(b"\"DENIED\"}}}"))
    );
}
