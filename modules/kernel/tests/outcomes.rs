mod support;

use os_kernel::{Caller, Cause, End, Kernel, Turn};
use support::{Fake, booted, linked, reason, spawn};

/// What the consumer received, and how the provider ended.
type Observed = (Vec<Vec<u8>>, Option<(End, Option<i32>)>);

fn epoch(kernel: &mut Kernel) -> &mut os_kernel::Epoch {
    kernel.epoch().unwrap_or_else(|_| std::process::abort())
}

/// One Say call from a linked consumer whose handler ends as scripted: what the consumer received, and the provider's end.
fn call(handler: (Cause, Option<i32>), result: &[u8]) -> Observed {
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
        initial.clone(),
        [("echo".into(), "Say".into(), b"{}".to_vec())].into(),
    );
    let handler_thread = "e1:thread:6".to_owned();
    platform
        .script
        .insert(handler_thread.clone(), [handler].into());
    platform.results.insert(handler_thread, result.to_vec());
    while epoch(&mut kernel)
        .turn(&mut platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
    let received = platform
        .transfers
        .iter()
        .filter(|(thread, entry, _)| thread == &initial && entry.is_none())
        .map(|(_, _, payload)| payload.clone())
        .collect();
    (
        received,
        epoch(&mut kernel)
            .wait(&Caller::Loader, &provider)
            .unwrap_or_default(),
    )
}

#[test]
fn q05_f08_a_modeled_error_malformed_output_and_provider_death_are_three_single_outcomes() {
    let modeled = br#"{"err":{"rejected":{"reason":"DENIED"}}}"#;
    assert_eq!(
        call((Cause::Exit, Some(0)), modeled),
        (vec![modeled.to_vec()], None)
    );
    let (received, end) = call((Cause::Exit, Some(0)), br#"{"result":1}"#);
    assert_eq!(
        received,
        [br#"{"err":{"interrupted":{"outcome":"FAILED"}}}"#.to_vec()]
    );
    assert_eq!(end, Some((End::Faulted, None)));
    let (received, end) = call((Cause::Fault, None), b"");
    assert_eq!(
        received,
        [br#"{"err":{"interrupted":{"outcome":"UNKNOWN"}}}"#.to_vec()]
    );
    assert_eq!(end, Some((End::Faulted, None)));
}

#[test]
fn k03_a_suspended_thread_is_never_dispatched_while_a_ready_peer_runs() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let held = spawn(&mut kernel, &mut platform);
    let peer = spawn(&mut kernel, &mut platform);
    let first = |kernel: &mut Kernel, process: &str| {
        epoch(kernel)
            .processes
            .get(process)
            .and_then(|found| found.threads.first().cloned())
            .unwrap_or_default()
    };
    let (held_thread, peer_thread) = (first(&mut kernel, &held), first(&mut kernel, &peer));
    platform.script.insert(
        peer_thread.clone(),
        [
            (Cause::Yield, None),
            (Cause::Yield, None),
            (Cause::Yield, None),
        ]
        .into(),
    );
    assert_eq!(epoch(&mut kernel).resume(&Caller::Loader, &peer), Ok(()));
    while epoch(&mut kernel)
        .turn(&mut platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
    assert!(!platform.dispatched.contains(&held_thread));
    assert_eq!(
        platform
            .dispatched
            .iter()
            .filter(|thread| **thread == peer_thread)
            .count(),
        4
    );
    assert_eq!(
        reason(epoch(&mut kernel).kill(&Caller::Process(held.clone()), &peer, &mut platform)),
        "Denied"
    );
}
