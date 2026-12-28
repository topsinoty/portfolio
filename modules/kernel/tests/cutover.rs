mod support;

use os_kernel::{Caller, Cause, Kernel, Turn};
use support::{Fake, booted, linked, live, reason, spawn};

fn admitted(kernel: &mut Kernel, platform: &mut Fake, caller: &str) -> String {
    while live(kernel)
        .turn(platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {
        let found = live(kernel)
            .calls
            .values()
            .find(|call| call.caller_thread == caller)
            .and_then(|call| call.handler.clone());
        if let Some(handler) = found {
            return handler;
        }
    }
    String::new()
}

#[test]
fn l09_a_call_admitted_before_cutover_drains_on_the_old_provider_and_a_later_call_runs_on_the_successor()
 {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let (consumer, old, _) = linked(&mut kernel, &mut platform);
    let successor = spawn(&mut kernel, &mut platform);
    assert_eq!(
        live(&mut kernel).resume(&Caller::Loader, &successor),
        Ok(())
    );
    let first = live(&mut kernel)
        .processes
        .get(&consumer)
        .and_then(|found| found.threads.first().cloned())
        .unwrap_or_default();
    platform
        .script
        .insert(first.clone(), [(Cause::Trap, None)].into());
    platform.traps.insert(
        first.clone(),
        [("echo".into(), "Say".into(), b"{\"n\":1}".to_vec())].into(),
    );
    let held = admitted(&mut kernel, &mut platform, &first);
    platform.script.insert(
        held.clone(),
        [(Cause::Yield, None), (Cause::Yield, None)].into(),
    );
    platform
        .results
        .insert(held.clone(), b"{\"ok\":{\"n\":1}}".to_vec());
    let ordinary = Caller::Process(consumer.clone());
    assert_eq!(
        reason(live(&mut kernel).retarget(&ordinary, &old, &successor)),
        "Denied"
    );
    assert_eq!(
        live(&mut kernel).retarget(&Caller::Loader, &old, &successor),
        Ok(())
    );
    let second = live(&mut kernel)
        .fork_thread(&Caller::Loader, &consumer, "demo#Run", b"{}", &mut platform)
        .unwrap_or_default();
    platform
        .script
        .insert(second.clone(), [(Cause::Trap, None)].into());
    platform.traps.insert(
        second.clone(),
        [("echo".into(), "Say".into(), b"{\"n\":2}".to_vec())].into(),
    );
    let later = admitted(&mut kernel, &mut platform, &second);
    platform
        .results
        .insert(later.clone(), b"{\"ok\":{\"n\":2}}".to_vec());
    while live(&mut kernel)
        .turn(&mut platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
    let owner = |kernel: &mut Kernel, thread: &str| {
        live(kernel)
            .threads
            .get(thread)
            .map(|found| found.process.clone())
            .unwrap_or_default()
    };
    assert_eq!(owner(&mut kernel, &held), old);
    assert_eq!(owner(&mut kernel, &later), successor);
    let answers = |thread: &str| {
        platform
            .transfers
            .iter()
            .filter(|(to, entry, _)| to == thread && entry.is_none())
            .map(|(_, _, payload)| String::from_utf8_lossy(payload).into_owned())
            .collect::<Vec<_>>()
    };
    assert_eq!(answers(&first), ["{\"ok\":{\"n\":1}}"]);
    assert_eq!(answers(&second), ["{\"ok\":{\"n\":2}}"]);
    assert!(
        platform
            .dispatched
            .iter()
            .filter(|thread| **thread == held)
            .count()
            >= 3
    );
}
