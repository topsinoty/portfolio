use os_contracts::LAST_TICK;
use os_contracts::os::types::types::{Contract, End, Error, Reason, Rejected, State};
use os_supervisor::watch::{RESTARTS, Watches};

mod support;
use support::Fake;

fn role() -> Contract {
    Contract {
        service: "os.files#Files".into(),
        version: "0.4.0".into(),
        pin: "sha256:files".into(),
    }
}

fn reason(result: Result<impl Sized, Error>) -> Option<Reason> {
    match result {
        Err(Error::Rejected(Rejected { reason })) => Some(reason),
        _ => None,
    }
}

#[test]
fn s09_observations_bind_to_the_authenticated_target_and_a_forged_renewal_is_denied() {
    let mut fake = Fake::with("p1", State::Active);
    let mut watches = Watches::default();
    let forged = watches.watch("p2", 0, "p1", 10, None, &mut fake);
    assert_eq!(reason(forged), Some(Reason::Denied));
    let watch = watches
        .watch("p1", 0, "p1", 10, None, &mut fake)
        .unwrap_or_default();
    assert_eq!(
        reason(watches.progress("p2", 5, &watch)),
        Some(Reason::Denied)
    );
    assert_eq!(reason(watches.unwatch("p2", &watch)), Some(Reason::Denied));
    assert_eq!(
        reason(watches.progress("p1", 5, "none")),
        Some(Reason::Missing)
    );
    watches.investigate(10, &mut fake).unwrap_or_default();
    assert_eq!(
        fake.count("inspect p1"),
        1,
        "a forged renewal moved nothing"
    );
}

#[test]
fn s09_a_role_the_caller_does_not_serve_is_denied() {
    let mut fake = Fake::with("p2", State::Active);
    let mut watches = Watches::default();
    let watched = watches.watch("p1", 0, "p1", 10, Some(role()), &mut fake);
    assert_eq!(reason(watched), Some(Reason::Denied));
}

#[test]
fn s09_p02_deadlines_count_from_the_kernel_tick_expire_at_equality_and_never_overflow() {
    let mut fake = Fake::with("p1", State::Active);
    let mut watches = Watches::default();
    assert_eq!(
        reason(watches.watch("p1", 0, "p1", 0, None, &mut fake)),
        Some(Reason::Invalid)
    );
    assert_eq!(
        reason(watches.watch("p1", LAST_TICK - 5, "p1", 10, None, &mut fake)),
        Some(Reason::Invalid)
    );
    let watch = watches
        .watch("p1", 100, "p1", 10, None, &mut fake)
        .unwrap_or_default();
    assert_eq!(watches.progress("p1", 105, &watch), Ok(()));
    watches.investigate(114, &mut fake).unwrap_or_default();
    assert!(fake.calls.is_empty());
    watches.investigate(115, &mut fake).unwrap_or_default();
    assert_eq!(fake.calls.first().map(String::as_str), Some("inspect p1"));
}

#[test]
fn s09_expiry_triggers_investigation_and_an_ended_target_is_never_killed() {
    let mut fake = Fake::with("p1", State::Terminated);
    fake.ends.insert("p1".into(), End::Exited);
    let mut watches = Watches::default();
    watches
        .watch("p1", 0, "p1", 10, None, &mut fake)
        .unwrap_or_default();
    watches.investigate(10, &mut fake).unwrap_or_default();
    assert_eq!(fake.calls, ["inspect p1", "wait p1"]);
    assert_eq!(fake.records.len(), 1);
}

#[test]
fn s09_a_hung_target_is_isolated_stopped_confirmed_reported_once_then_restarted() {
    let mut fake = Fake::with("p1", State::Active);
    let mut watches = Watches::default();
    watches
        .watch("p1", 0, "p1", 10, Some(role()), &mut fake)
        .unwrap_or_default();
    fake.calls.clear();
    watches.investigate(10, &mut fake).unwrap_or_default();
    watches.investigate(50, &mut fake).unwrap_or_default();
    assert_eq!(
        fake.calls,
        [
            "inspect p1",
            "suspend p1",
            "kill p1",
            "wait p1",
            "require os.files#Files"
        ]
    );
    assert_eq!(fake.records.len(), 1);
}

#[test]
fn s09_no_restart_without_confirmed_cleanup() {
    let mut fake = Fake::with("p1", State::Active);
    fake.stuck = true;
    let mut watches = Watches::default();
    watches
        .watch("p1", 0, "p1", 10, Some(role()), &mut fake)
        .unwrap_or_default();
    fake.calls.clear();
    watches.investigate(10, &mut fake).unwrap_or_default();
    assert_eq!(fake.count("kill"), 1);
    assert_eq!(fake.count("require"), 0);
    assert_eq!(fake.records.len(), 1);
}

#[test]
fn s09_a_missing_target_is_reported_once_and_nothing_is_stopped_or_restarted() {
    let mut fake = Fake::with("p1", State::Active);
    let mut watches = Watches::default();
    watches
        .watch("p1", 0, "p1", 10, Some(role()), &mut fake)
        .unwrap_or_default();
    fake.states.clear();
    fake.calls.clear();
    watches.investigate(10, &mut fake).unwrap_or_default();
    assert_eq!(fake.calls, ["inspect p1"]);
    assert_eq!(fake.records.len(), 1);
}

#[test]
fn s09_restarts_of_one_role_are_bounded() {
    let mut fake = Fake::default();
    let mut watches = Watches::default();
    for round in 0..=RESTARTS {
        let process = format!("p{round}");
        fake.states.insert(process.clone(), State::Active);
        fake.serving
            .insert("os.files#Files".into(), process.clone());
        let tick = round * 100;
        watches
            .watch(&process, tick, &process, 10, Some(role()), &mut fake)
            .unwrap_or_default();
        watches
            .investigate(tick + 10, &mut fake)
            .unwrap_or_default();
    }
    assert_eq!(fake.count("require") as u64, 2 * RESTARTS + 1);
    assert_eq!(fake.count("kill") as u64, RESTARTS + 1);
    assert_eq!(fake.records.len() as u64, RESTARTS + 1);
}

#[test]
fn s09_unwatch_ends_observation() {
    let mut fake = Fake::with("p1", State::Active);
    let mut watches = Watches::default();
    let watch = watches
        .watch("p1", 0, "p1", 10, None, &mut fake)
        .unwrap_or_default();
    assert_eq!(watches.unwatch("p1", &watch), Ok(()));
    watches.investigate(10, &mut fake).unwrap_or_default();
    assert!(fake.calls.is_empty() && fake.records.is_empty());
    assert_eq!(
        reason(watches.progress("p1", 11, &watch)),
        Some(Reason::Missing)
    );
}
