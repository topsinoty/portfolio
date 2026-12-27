mod support;

use os_kernel::Error;
use support::{Fake, Spec, artifact, contract, epoch, live, loader};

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

#[test]
fn s12_only_the_module_bound_to_the_role_may_link_a_facility() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.facilities.insert(("demo#F".into(), "demo#A".into()));
    loader
        .approved
        .insert(("demo#A".into(), "demo#F".into(), "Show".into()));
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

#[test]
fn i01_a_need_is_granted_at_start_only_to_the_module_bound_to_the_role_it_is_approved_for() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    loader.approved = [("demo#A".into(), "demo#Kernel".into(), "Grant".into())].into();
    let spec = |name, exports| Spec {
        name,
        imports: &[],
        exports,
        needs: &[("demo#Kernel", "Grant")],
        threads: 1,
    };
    loader
        .load(&artifact(&spec("granter", &["A"])))
        .unwrap_or_default();
    loader
        .load(&artifact(&spec("app", &["B"])))
        .unwrap_or_default();
    let mut holds = |role: &str| {
        let instance = loader.require(&contract(role), live(&mut kernel), &mut platform);
        let process = loader
            .locate(&instance.unwrap_or_default())
            .unwrap_or_default();
        !process.is_empty()
            && live(&mut kernel)
                .grants
                .values()
                .any(|right| right.subject == process)
    };
    assert!(!holds("B"));
    assert!(holds("A"));
}
