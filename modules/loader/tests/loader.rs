mod support;

use os_kernel::{Error, Reason};
use support::{Fake, Spec, artifact, bundle, contract, epoch, image, live, loader, manifest, seal};

fn reason<T: std::fmt::Debug>(result: Result<T, Error>) -> String {
    match result {
        Err(Error::Rejected(rejected)) => format!("{:?}", rejected.reason)
            .rsplit("::")
            .next()
            .unwrap_or_default()
            .to_owned(),
        other => format!("{other:?}"),
    }
}

const A: Spec = Spec {
    name: "a",
    imports: &[],
    exports: &["A"],
    needs: &[],
    threads: 2,
};

#[test]
fn l01_inspect_keeps_nothing_and_load_stages_once() {
    let mut loader = loader();
    let bytes = artifact(&A);
    assert!(loader.inspect(&bytes).is_ok());
    assert!(loader.staged.is_empty());
    let first = loader.load(&bytes);
    assert_eq!(first, loader.load(&bytes));
    assert_eq!(loader.staged.len(), 1);
}

#[test]
fn m01_duplicate_aliases_and_zero_limits_are_invalid() {
    let loader = loader();
    let duplicate = Spec {
        name: "x",
        imports: &[("first", "A", false), ("second", "A", false)],
        exports: &[],
        needs: &[],
        threads: 1,
    };
    assert_eq!(reason(loader.inspect(&artifact(&duplicate))), "Invalid");
    assert_eq!(
        reason(loader.inspect(&artifact(&Spec { threads: 0, ..A }))),
        "Invalid"
    );
}

#[test]
fn m02_c04_a_missing_or_self_pinned_bundle_is_invalid() {
    let loader = loader();
    let image = image(&[], &[support::interface("A")], 0);
    let manifest = manifest(&A, &image);
    assert_eq!(
        reason(loader.inspect(&seal(&image, manifest.as_bytes(), vec![]))),
        "Invalid"
    );
    let forged = manifest.replace(&contract("A").pin, &os_loader::pin(b"forged"));
    assert_eq!(
        reason(loader.inspect(&seal(&image, forged.as_bytes(), vec![b"forged".to_vec()]))),
        "Invalid"
    );
    assert!(
        loader
            .inspect(&seal(&image, manifest.as_bytes(), vec![bundle("A")]))
            .is_ok()
    );
}

#[test]
fn c03_an_extra_export_or_another_profile_is_refused() {
    let loader = loader();
    let image = image(&[], &[support::interface("A"), support::interface("B")], 0);
    assert_eq!(
        reason(loader.inspect(&seal(
            &image,
            manifest(&A, &image).as_bytes(),
            vec![bundle("A")]
        ))),
        "Invalid"
    );
    let other = manifest(&A, &image).replace("browser-component", "native");
    assert_eq!(
        reason(loader.inspect(&seal(&image, other.as_bytes(), vec![bundle("A")]))),
        "Unsupported"
    );
}

#[test]
fn l02_two_candidates_conflict_until_a_choice_selects_one() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.load(&artifact(&A)).unwrap_or_default();
    let second = loader
        .load(&artifact(&Spec { name: "a2", ..A }))
        .unwrap_or_default();
    assert_eq!(
        reason(loader.require(&contract("A"), live(&mut kernel), &mut platform)),
        "Conflict"
    );
    loader.choices.insert(
        (
            contract("A").service,
            contract("A").version,
            contract("A").pin,
        ),
        second.clone(),
    );
    let required = loader.require(&contract("A"), live(&mut kernel), &mut platform);
    assert!(required.is_ok(), "{required:?}");
    let instance = required.unwrap_or_default();
    assert_eq!(
        loader
            .instances
            .get(&instance)
            .map(|found| found.module.clone()),
        Some(second)
    );
}

#[test]
fn l04_a_cycle_conflicts_and_a_shared_provider_starts_once() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader
        .load(&artifact(&Spec {
            name: "b",
            imports: &[("c", "C", false)],
            exports: &["B"],
            needs: &[],
            threads: 1,
        }))
        .unwrap_or_default();
    loader
        .load(&artifact(&Spec {
            name: "c",
            imports: &[("b", "B", false)],
            exports: &["C"],
            needs: &[],
            threads: 1,
        }))
        .unwrap_or_default();
    assert_eq!(
        reason(loader.require(&contract("B"), live(&mut kernel), &mut platform)),
        "Conflict"
    );
    assert_eq!(platform.domains, 0);
    let (mut loader, mut kernel, mut platform) = (support::loader(), epoch(), Fake::default());
    loader.load(&artifact(&A)).unwrap_or_default();
    loader
        .load(&artifact(&Spec {
            name: "b",
            imports: &[("a", "A", false)],
            exports: &["B"],
            needs: &[("demo#A", "Call")],
            threads: 1,
        }))
        .unwrap_or_default();
    loader
        .load(&artifact(&Spec {
            name: "c",
            imports: &[("a", "A", false)],
            exports: &["C"],
            needs: &[("demo#A", "Call")],
            threads: 1,
        }))
        .unwrap_or_default();
    loader
        .load(&artifact(&Spec {
            name: "d",
            imports: &[("b", "B", false), ("c", "C", false)],
            exports: &["D"],
            needs: &[("demo#B", "Call"), ("demo#C", "Call")],
            threads: 1,
        }))
        .unwrap_or_default();
    assert!(
        loader
            .require(&contract("D"), live(&mut kernel), &mut platform)
            .is_ok()
    );
    assert_eq!(platform.domains, 4);
    assert_eq!(
        loader
            .instances
            .values()
            .filter(|instance| instance.exports.contains(&contract("A")))
            .count(),
        1
    );
}

#[test]
fn l07_a_required_provider_is_busy_and_an_unapproved_need_is_denied() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.load(&artifact(&A)).unwrap_or_default();
    loader
        .load(&artifact(&Spec {
            name: "b",
            imports: &[("a", "A", false)],
            exports: &["B"],
            needs: &[("demo#A", "Call")],
            threads: 1,
        }))
        .unwrap_or_default();
    let consumer = loader
        .require(&contract("B"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    let provider = loader
        .require(&contract("A"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    assert_eq!(
        reason(loader.deactivate(&provider, live(&mut kernel), &mut platform)),
        "Busy"
    );
    assert_eq!(
        loader.deactivate(&consumer, live(&mut kernel), &mut platform),
        Ok(())
    );
    assert_eq!(
        loader.deactivate(&provider, live(&mut kernel), &mut platform),
        Ok(())
    );
    loader
        .load(&artifact(&Spec {
            name: "e",
            imports: &[],
            exports: &["C"],
            needs: &[("os.files#Files", "Write")],
            threads: 1,
        }))
        .unwrap_or_default();
    assert_eq!(
        reason(loader.require(&contract("C"), live(&mut kernel), &mut platform)),
        Reason::Denied.to_string_name()
    );
}

trait Named {
    fn to_string_name(&self) -> String;
}

impl Named for Reason {
    fn to_string_name(&self) -> String {
        format!("{self:?}")
            .rsplit("::")
            .next()
            .unwrap_or_default()
            .to_owned()
    }
}

#[test]
fn s12_only_the_module_bound_to_the_role_may_link_a_facility() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.facilities.insert(("demo#F".into(), "demo#A".into()));
    loader.approved.insert(("demo#F".into(), "Show".into()));
    let spec = |name, exports| Spec {
        name,
        imports: &[("f", "F", false)],
        exports,
        needs: &[("demo#F", "Show")],
        threads: 1,
    };
    let driver = loader
        .load(&artifact(&spec("driver", &["A"])))
        .unwrap_or_default();
    loader
        .load(&artifact(&spec("app", &["B"])))
        .unwrap_or_default();
    let posing = loader
        .load(&artifact(&spec("posing", &["A", "C"])))
        .unwrap_or_default();
    assert_ne!(driver, posing);
    let role = contract("A");
    loader
        .choices
        .insert((role.service, role.version, role.pin), driver);
    assert_eq!(
        reason(loader.require(&contract("B"), live(&mut kernel), &mut platform)),
        "Denied"
    );
    assert_eq!(
        reason(loader.require(&contract("C"), live(&mut kernel), &mut platform)),
        "Denied"
    );
    let required = loader.require(&contract("A"), live(&mut kernel), &mut platform);
    assert!(required.is_ok(), "{required:?}");
    let process = loader
        .locate(&required.unwrap_or_default())
        .unwrap_or_default();
    let link = live(&mut kernel)
        .links
        .iter()
        .find(|((consumer, _), _)| consumer == &process)
        .map(|(_, link)| link.provider.clone());
    assert_eq!(link.as_deref(), Some(os_kernel::PLATFORM));
}
