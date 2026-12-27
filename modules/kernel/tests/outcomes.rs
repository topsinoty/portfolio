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

fn request(payload: &[u8]) -> os_kernel::Request<'_> {
    os_kernel::Request {
        service: "demo#Echo",
        operation: "Say",
        payload,
    }
}

fn ready(kernel: &mut Kernel, platform: &mut Fake) -> String {
    let process = spawn(kernel, platform);
    assert_eq!(epoch(kernel).resume(&Caller::Loader, &process), Ok(()));
    while epoch(kernel)
        .turn(platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
    process
}

#[test]
fn q02_each_call_is_delivered_once_in_order_and_gets_only_its_own_result() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let (slow, fast) = (
        ready(&mut kernel, &mut platform),
        ready(&mut kernel, &mut platform),
    );
    let mut invoke = |kernel: &mut Kernel, provider: &str, payload: &[u8]| {
        let call = epoch(kernel)
            .invoke(
                &Caller::Controller,
                provider,
                &request(payload),
                &mut platform,
            )
            .unwrap_or_default();
        let handler = epoch(kernel)
            .calls
            .get(&call)
            .and_then(|found| found.handler.clone())
            .unwrap_or_default();
        (call, handler)
    };
    let (first, first_handler) = invoke(&mut kernel, &slow, b"{\"n\":1}");
    let (second, second_handler) = invoke(&mut kernel, &fast, b"{\"n\":2}");
    let (queued, queued_handler) = invoke(&mut kernel, &slow, b"{\"n\":3}");
    platform.script.insert(
        first_handler.clone(),
        [(Cause::Yield, None), (Cause::Yield, None)].into(),
    );
    for (handler, result) in [
        (&first_handler, "1"),
        (&second_handler, "2"),
        (&queued_handler, "3"),
    ] {
        platform.results.insert(
            handler.clone(),
            format!("{{\"ok\":{{\"n\":{result}}}}}").into_bytes(),
        );
    }
    while epoch(&mut kernel)
        .turn(&mut platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
    let first_at = |thread: &str| platform.dispatched.iter().position(|found| found == thread);
    let last_at = |thread: &str| {
        platform
            .dispatched
            .iter()
            .rposition(|found| found == thread)
    };
    assert!(last_at(&second_handler) < last_at(&first_handler));
    assert!(last_at(&first_handler) < first_at(&queued_handler));
    let entered = |thread: &str| {
        platform
            .transfers
            .iter()
            .filter(|(found, entry, _)| found == thread && entry.is_some())
            .count()
    };
    assert_eq!(
        [
            entered(&first_handler),
            entered(&second_handler),
            entered(&queued_handler)
        ],
        [1, 1, 1]
    );
    for (call, result) in [(&second, "2"), (&first, "1"), (&queued, "3")] {
        assert_eq!(
            epoch(&mut kernel).take(call),
            Some(format!("{{\"ok\":{{\"n\":{result}}}}}").into_bytes())
        );
        assert_eq!(epoch(&mut kernel).take(call), None);
    }
}

#[test]
fn p04_each_dispatch_cause_is_honoured_and_only_exit_may_carry_a_code() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let scripts: [&[(Cause, Option<i32>)]; 3] = [
        &[
            (Cause::Yield, None),
            (Cause::Expired, None),
            (Cause::Exit, Some(7)),
        ],
        &[(Cause::Yield, Some(3))],
        &[(Cause::Fault, None)],
    ];
    let mut processes = Vec::new();
    for script in scripts {
        let process = spawn(&mut kernel, &mut platform);
        let thread = epoch(&mut kernel)
            .processes
            .get(&process)
            .and_then(|found| found.threads.first().cloned())
            .unwrap_or_default();
        platform
            .script
            .insert(thread.clone(), script.iter().copied().collect());
        assert_eq!(epoch(&mut kernel).resume(&Caller::Loader, &process), Ok(()));
        processes.push((process, thread));
    }
    while epoch(&mut kernel)
        .turn(&mut platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
    let ended = |kernel: &mut Kernel, process: &str| {
        epoch(kernel)
            .wait(&Caller::Loader, process)
            .unwrap_or_default()
    };
    let [(served, served_thread), (malformed, _), (faulted, _)] = processes.as_slice() else {
        panic!("three processes")
    };
    assert_eq!(
        platform
            .dispatched
            .iter()
            .filter(|thread| thread == &served_thread)
            .count(),
        3
    );
    assert_eq!(
        epoch(&mut kernel)
            .processes
            .get(served)
            .and_then(|found| found.last_code),
        Some(7)
    );
    assert_eq!(ended(&mut kernel, served), None);
    assert_eq!(ended(&mut kernel, malformed), Some((End::Faulted, None)));
    assert_eq!(ended(&mut kernel, faulted), Some((End::Faulted, None)));
}

#[test]
fn q04_an_expired_queued_call_is_cancelled_unrun_a_running_one_is_unknown_and_no_late_result_crosses()
 {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let provider = ready(&mut kernel, &mut platform);
    let baseline = epoch(&mut kernel).live_threads();
    let invoke = |kernel: &mut Kernel, platform: &mut Fake, payload: &[u8]| {
        let call = epoch(kernel)
            .invoke(&Caller::Controller, &provider, &request(payload), platform)
            .unwrap_or_default();
        let handler = epoch(kernel)
            .calls
            .get(&call)
            .and_then(|found| found.handler.clone())
            .unwrap_or_default();
        (call, handler)
    };
    let (running, running_handler) = invoke(&mut kernel, &mut platform, b"{\"n\":1}");
    platform.script.insert(
        running_handler.clone(),
        [(Cause::Yield, None), (Cause::Yield, None)].into(),
    );
    platform
        .results
        .insert(running_handler.clone(), b"{\"ok\":{\"n\":1}}".to_vec());
    assert!(epoch(&mut kernel).turn(&mut platform).is_ok());
    assert!(platform.dispatched.contains(&running_handler));
    let unknown = epoch(&mut kernel).abandon(&running);
    assert!(format!("{unknown:?}").contains("Unknown"), "{unknown:?}");
    let mut queued = Vec::new();
    for round in 0..2 * support::limits().threads {
        let (call, handler) = invoke(
            &mut kernel,
            &mut platform,
            format!("{{\"n\":{round}}}").as_bytes(),
        );
        assert!(!handler.is_empty(), "round {round}");
        let cancelled = epoch(&mut kernel).abandon(&call);
        assert!(
            format!("{cancelled:?}").contains("Cancelled"),
            "{cancelled:?}"
        );
        queued.push((call, handler));
    }
    let (next, next_handler) = invoke(&mut kernel, &mut platform, b"{\"n\":9}");
    platform
        .results
        .insert(next_handler, b"{\"ok\":{\"n\":9}}".to_vec());
    while epoch(&mut kernel)
        .turn(&mut platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
    assert_eq!(
        epoch(&mut kernel).take(&next),
        Some(b"{\"ok\":{\"n\":9}}".to_vec())
    );
    assert_eq!(epoch(&mut kernel).take(&running), None);
    for (call, handler) in &queued {
        assert!(!platform.dispatched.contains(handler));
        assert_eq!(epoch(&mut kernel).take(call), None);
    }
    assert_eq!(epoch(&mut kernel).live_threads(), baseline);
    assert!(epoch(&mut kernel).calls.is_empty());
}
