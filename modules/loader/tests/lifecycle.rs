mod support;

use os_kernel::{Epoch, Error};
use support::{
    Fake, Spec, artifact, bundle, contract, epoch, image, interface, live, loader, manifest, seal,
};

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

/// Live processes, grants, links and leases: what a failed or repeated activation must not change.
fn inventory(epoch: &Epoch) -> (usize, usize, usize, usize) {
    let live = epoch
        .processes
        .values()
        .filter(|process| process.end.is_none())
        .count();
    (
        live,
        epoch.grants.len(),
        epoch.links.len(),
        epoch.leases.len(),
    )
}

#[test]
fn l03_an_absent_optional_provider_is_observable_and_does_not_block_activation() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.load(&artifact(&A)).unwrap_or_default();
    let spec = Spec {
        name: "b",
        imports: &[("a", "A", false), ("d", "D", true)],
        exports: &["B"],
        needs: &[],
        threads: 1,
    };
    loader.load(&artifact(&spec)).unwrap_or_default();
    let instance = loader.require(&contract("B"), live(&mut kernel), &mut platform);
    assert!(instance.is_ok(), "{instance:?}");
    let process = loader
        .locate(&instance.unwrap_or_default())
        .unwrap_or_default();
    let aliases: Vec<&str> = live(&mut kernel)
        .links
        .keys()
        .filter(|(consumer, _)| consumer == &process)
        .map(|(_, alias)| alias.as_str())
        .collect();
    assert_eq!(aliases, [support::interface("A")]);
}

#[test]
fn l05_repeated_activation_returns_the_one_published_instance() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    let module = loader.load(&artifact(&A)).unwrap_or_default();
    let first = loader.activate(&module, live(&mut kernel), &mut platform);
    let after = inventory(live(&mut kernel));
    assert_eq!(
        first,
        loader.activate(&module, live(&mut kernel), &mut platform)
    );
    assert_eq!(
        first,
        loader.require(&contract("A"), live(&mut kernel), &mut platform)
    );
    assert_eq!(inventory(live(&mut kernel)), after);
    assert_eq!((loader.instances.len(), platform.domains), (1, 1));
}

#[test]
fn l06_a_failed_activation_leaves_no_trace_and_earlier_services_stand() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.load(&artifact(&A)).unwrap_or_default();
    let provider = loader
        .require(&contract("A"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    let spec = Spec {
        name: "b",
        imports: &[("a", "A", false)],
        exports: &["B"],
        needs: &[("demo#A", "Call")],
        threads: 1,
    };
    loader.load(&artifact(&spec)).unwrap_or_default();
    let before = inventory(live(&mut kernel));
    platform.refuse_after = Some(platform.domains);
    assert_eq!(
        reason(loader.require(&contract("B"), live(&mut kernel), &mut platform)),
        "Exhausted"
    );
    assert_eq!(inventory(live(&mut kernel)), before);
    assert_eq!(loader.instances.keys().collect::<Vec<_>>(), [&provider]);
    let process = loader.locate(&provider).unwrap_or_default();
    assert!(
        live(&mut kernel)
            .processes
            .get(&process)
            .is_some_and(|found| found.end.is_none())
    );
}

#[test]
fn m05_staging_implies_no_process_or_authority_and_a_missing_provider_is_reported() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    let spec = Spec {
        name: "b",
        imports: &[("a", "A", false)],
        exports: &["B"],
        needs: &[("demo#A", "Call")],
        threads: 1,
    };
    assert!(loader.load(&artifact(&spec)).is_ok());
    assert_eq!(inventory(live(&mut kernel)), (0, 0, 0, 0));
    assert_eq!(
        reason(loader.require(&contract("B"), live(&mut kernel), &mut platform)),
        "Missing"
    );
    assert_eq!(
        (inventory(live(&mut kernel)), platform.domains),
        ((0, 0, 0, 0), 0)
    );
    assert_eq!(loader.staged.len(), 1);
}

#[test]
fn m03_m04_a_service_a_command_and_a_driver_are_admitted_from_bytes_alone_by_one_path() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.facilities.insert(("demo#F".into(), "demo#C".into()));
    let specs = [
        Spec {
            name: "service",
            imports: &[],
            exports: &["A", "B"],
            needs: &[],
            threads: 1,
        },
        Spec {
            name: "command",
            imports: &[],
            exports: &["D"],
            needs: &[],
            threads: 1,
        },
        Spec {
            name: "driver",
            imports: &[("f", "F", false)],
            exports: &["C"],
            needs: &[],
            threads: 1,
        },
    ];
    for spec in &specs {
        assert!(loader.load(&artifact(spec)).is_ok());
    }
    for role in ["A", "B", "D", "C"] {
        let started = loader.require(&contract(role), live(&mut kernel), &mut platform);
        assert!(started.is_ok(), "{role}: {started:?}");
    }
    assert_eq!(loader.instances.len(), 3);
}

#[test]
fn c06_changing_any_one_field_of_a_contract_reference_is_refused_never_substituted() {
    let loader = loader();
    let image = image(&[], &[interface("A")], 0);
    let exact = manifest(&A, &image);
    assert!(
        loader
            .inspect(&seal(&image, exact.as_bytes(), vec![bundle("A")]))
            .is_ok()
    );
    let (service, version, pin) = (
        contract("A").service,
        contract("A").version,
        contract("A").pin,
    );
    let changes = [
        (
            format!("service = '{service}'"),
            "service = 'demo#B'".to_owned(),
        ),
        (format!("version = '{version}'"), "version = '2'".to_owned()),
        (
            format!("pin = '{pin}'"),
            format!("pin = '{}'", contract("B").pin),
        ),
    ];
    for (from, to) in changes {
        assert!(exact.contains(&from), "{from}");
        let changed = exact.replacen(&from, &to, 1);
        assert_eq!(
            reason(loader.inspect(&seal(&image, changed.as_bytes(), vec![bundle("A")]))),
            "Invalid",
            "{to}"
        );
    }
}

#[test]
fn l10_a_dead_provider_is_withdrawn_its_mandatory_consumers_wait_and_optional_ones_progress() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.load(&artifact(&A)).unwrap_or_default();
    let consumer = |name, optional| Spec {
        name,
        imports: if optional {
            &[("a", "A", true)]
        } else {
            &[("a", "A", false)]
        },
        exports: if optional { &["C"] } else { &["B"] },
        needs: &[],
        threads: 1,
    };
    let (mandatory, optional) = (consumer("b", false), consumer("c", true));
    loader.load(&artifact(&mandatory)).unwrap_or_default();
    loader.load(&artifact(&optional)).unwrap_or_default();
    let process =
        |loader: &os_loader::Loader, instance: &str| loader.locate(instance).unwrap_or_default();
    let b = loader
        .require(&contract("B"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    let c = loader
        .require(&contract("C"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    let a = loader
        .require(&contract("A"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    let (provider, waiting, independent) = (
        process(&loader, &a),
        process(&loader, &b),
        process(&loader, &c),
    );
    assert_eq!(
        live(&mut kernel).end(&provider, os_kernel::End::Faulted, None, &mut platform),
        Ok(())
    );
    assert_eq!(loader.sweep(live(&mut kernel)), Ok(()));
    let suspended = |kernel: &mut os_kernel::Kernel, id: &str| {
        live(kernel)
            .processes
            .get(id)
            .is_some_and(|found| found.suspended)
    };
    assert!(suspended(&mut kernel, &waiting));
    assert!(!suspended(&mut kernel, &independent));
    assert!(
        live(&mut kernel)
            .links
            .values()
            .all(|link| link.provider != provider)
    );
    assert_eq!(reason(loader.locate(&a)), "Missing");
    assert_eq!(
        live(&mut kernel).wait(&os_kernel::Caller::Loader, &provider),
        Ok(Some((os_kernel::End::Faulted, None)))
    );
    let successor = loader
        .require(&contract("A"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    assert_ne!(successor, a);
    assert!(
        live(&mut kernel)
            .processes
            .get(&process(&loader, &successor))
            .is_some_and(|found| found.end.is_none())
    );
}
