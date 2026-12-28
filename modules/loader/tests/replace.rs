mod support;

use os_kernel::{Call, Caller, Epoch, Error, Kernel, Turn};
use os_loader::Loader;
use support::{Fake, Spec, artifact, contract, epoch, live, loader};

fn reason<T: std::fmt::Debug>(result: Result<T, Error>) -> String {
    match result {
        Err(Error::Rejected(rejected)) => format!("{:?}", rejected.reason).replace("Reason::", ""),
        other => format!("{other:?}"),
    }
}

const A: Spec = Spec {
    name: "a",
    imports: &[],
    exports: &["A"],
    needs: &[],
    threads: 1,
};
const A2: Spec = Spec { name: "a2", ..A };
const B: Spec = Spec {
    name: "b",
    imports: &[("a", "A", false)],
    exports: &["B"],
    needs: &[],
    threads: 1,
};

/// A consumer B bound to provider A, both started and serving.
fn bound() -> (Loader, Kernel, Fake, String, String) {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.load(&artifact(&A)).unwrap_or_default();
    loader.load(&artifact(&B)).unwrap_or_default();
    loader
        .require(&contract("B"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    let provider = loader
        .instances
        .iter()
        .find(|(_, found)| {
            found
                .exports
                .iter()
                .any(|export| export.service == "demo#A")
        })
        .map(|(id, _)| id.clone())
        .unwrap_or_default();
    run(&mut kernel, &mut platform);
    let consumer = loader
        .instances
        .values()
        .find(|found| !found.required.is_empty())
        .map(|found| found.process.clone())
        .unwrap_or_default();
    (loader, kernel, platform, provider, consumer)
}

fn run(kernel: &mut Kernel, platform: &mut Fake) {
    while live(kernel)
        .turn(platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
}

fn route(epoch: &Epoch, consumer: &str) -> String {
    epoch
        .links
        .iter()
        .find(|((from, _), _)| from == consumer)
        .map(|(_, link)| link.provider.clone())
        .unwrap_or_default()
}

#[test]
fn l08_replace_is_busy_under_an_exclusive_lease_and_a_failed_candidate_keeps_the_previous_provider()
{
    let (mut loader, mut kernel, mut platform, provider, consumer) = bound();
    let old = loader.locate(&provider).unwrap_or_default();
    let lease = live(&mut kernel)
        .reserve(&Caller::Loader, &old, "display", 1)
        .unwrap_or_default();
    let processes = live(&mut kernel).processes.len();
    assert_eq!(
        reason(loader.replace(
            &provider,
            &artifact(&A2),
            (None, 100),
            live(&mut kernel),
            &mut platform
        )),
        "Busy"
    );
    assert_eq!(live(&mut kernel).processes.len(), processes);
    assert_eq!(route(live(&mut kernel), &consumer), old);
    assert_eq!(
        live(&mut kernel).release_lease(&Caller::Loader, &lease),
        Ok(())
    );
    let other = Spec {
        name: "a3",
        exports: &["A", "B"],
        ..A
    };
    assert_eq!(
        reason(loader.replace(
            &provider,
            &artifact(&other),
            (None, 100),
            live(&mut kernel),
            &mut platform
        )),
        "Invalid"
    );
    assert_eq!(
        loader.replace(
            &provider,
            &artifact(&A2),
            (None, 100),
            live(&mut kernel),
            &mut platform
        ),
        Ok(())
    );
    let settled = loader
        .settle(101, live(&mut kernel), &mut platform)
        .unwrap_or_default();
    assert_eq!(settled.len(), 1);
    assert!(
        settled
            .iter()
            .all(|(_, result)| reason(result.clone()) == "Timeout")
    );
    assert_eq!(route(live(&mut kernel), &consumer), old);
    assert_eq!(loader.locate(&provider), Ok(old.clone()));
    assert!(loader.choices.is_empty());
    assert_eq!(
        loader.replace(
            &provider,
            &artifact(&A2),
            (None, 100),
            live(&mut kernel),
            &mut platform
        ),
        Ok(())
    );
    assert_eq!(route(live(&mut kernel), &consumer), old);
    run(&mut kernel, &mut platform);
    let settled = loader
        .settle(1, live(&mut kernel), &mut platform)
        .unwrap_or_default();
    let successor = settled
        .into_iter()
        .find_map(|(_, result)| result.ok())
        .unwrap_or_default();
    let new = loader.locate(&successor).unwrap_or_default();
    assert_ne!(new, old);
    assert_eq!(route(live(&mut kernel), &consumer), new);
    assert_eq!(reason(loader.locate(&provider)), "Missing");
    let providers: Vec<_> = loader
        .instances
        .values()
        .filter(|found| {
            found
                .exports
                .iter()
                .any(|export| export.service == "demo#A")
        })
        .collect();
    assert_eq!(providers.len(), 1);
    assert!(
        loader
            .instances
            .values()
            .all(|found| !found.providers.contains(&provider))
    );
    assert!(
        live(&mut kernel)
            .processes
            .get(&old)
            .is_some_and(|found| found.end.is_some())
    );
}

#[test]
fn l09_a_delivered_call_drains_on_the_retired_provider_while_new_calls_route_to_the_successor() {
    let (mut loader, mut kernel, mut platform, provider, consumer) = bound();
    let old = loader.locate(&provider).unwrap_or_default();
    let draining = Call {
        consumer: consumer.clone(),
        caller_thread: String::new(),
        provider: old.clone(),
        handler: None,
        delivered: true,
        tick: 0,
    };
    live(&mut kernel).calls.insert("held".into(), draining);
    assert_eq!(
        loader.replace(
            &provider,
            &artifact(&A2),
            (Some("waiter".into()), 100),
            live(&mut kernel),
            &mut platform
        ),
        Ok(())
    );
    run(&mut kernel, &mut platform);
    let settled = loader
        .settle(1, live(&mut kernel), &mut platform)
        .unwrap_or_default();
    assert_eq!(
        settled
            .iter()
            .map(|(waiter, _)| waiter.clone())
            .collect::<Vec<_>>(),
        [Some("waiter".to_owned())]
    );
    let new = route(live(&mut kernel), &consumer);
    assert_ne!(new, old);
    assert!(
        live(&mut kernel)
            .processes
            .get(&old)
            .is_some_and(|found| found.end.is_none())
    );
    assert_eq!(
        live(&mut kernel)
            .calls
            .get("held")
            .map(|call| call.provider.clone()),
        Some(old.clone())
    );
    live(&mut kernel).calls.remove("held");
    assert!(
        loader
            .settle(2, live(&mut kernel), &mut platform)
            .is_ok_and(|settled| settled.is_empty())
    );
    assert!(
        live(&mut kernel)
            .processes
            .get(&old)
            .is_some_and(|found| found.end.is_some())
    );
    assert_eq!(route(live(&mut kernel), &consumer), new);
}
