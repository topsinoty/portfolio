use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use os_boot::Controller;
use os_boot::config::{CATALOG, PROFILE};
use os_contracts::os::types::types::{Contract, Plan};
use os_loader::{pack, pin};

mod support;
use support::Fake;

#[path = "../../loader/tests/support/image.rs"]
mod component;

fn bundle(name: &str, version: &str) -> Vec<u8> {
    std::fs::read(format!(
        "{}/../../os/share/contracts/bundles/{name}@{version}.json",
        env!("CARGO_MANIFEST_DIR")
    ))
    .unwrap_or_default()
}

fn contract(service: &str, name: &str) -> (String, Contract) {
    let version = if name == "process" { "0.4.1" } else { "0.4.0" };
    let triple = Contract {
        service: service.into(),
        version: version.into(),
        pin: pin(&bundle(name, version)),
    };
    (format!("os:{name}/{name}@{version}"), triple)
}

fn artifact(imports: &[(&str, &str)], padding: usize) -> Vec<u8> {
    named("files", imports, padding)
}

/// A Files provider whose manifest carries the given package name.
fn named(name: &str, imports: &[(&str, &str)], padding: usize) -> Vec<u8> {
    let (files, exported) = contract("os.files#Files", "files");
    let imported: Vec<(String, Contract)> = imports
        .iter()
        .map(|(service, name)| contract(service, name))
        .collect();
    let image = component::image(
        &imported
            .iter()
            .map(|(alias, _)| alias.clone())
            .collect::<Vec<_>>(),
        std::slice::from_ref(&files),
        padding,
    );
    let line = |found: &Contract| {
        format!(
            "{{ service = '{}', version = '{}', pin = '{}' }}",
            found.service, found.version, found.pin
        )
    };
    let entries: Vec<String> = imported
        .iter()
        .map(|(alias, found)| {
            format!(
                "{{ alias = '{alias}', optional = false, contract = {} }}",
                line(found)
            )
        })
        .collect();
    let needs: Vec<String> = imports
        .iter()
        .flat_map(|(service, _)| {
            let actions: &[&str] = if *service == "os.loader#Loader" {
                &["Load", "Inspect"]
            } else {
                &["Inspect"]
            };
            actions
                .iter()
                .map(move |action| format!("{{ target = '{service}', action = '{action}' }}"))
        })
        .collect();
    let manifest = format!(
        "name = '{name}'\nversion = '1.0.0'\nprofile = 'browser-component'\nimage-pin = '{}'\nimports = [{}]\nexports = [{}]\nneeds = [{}]\n\n[limits]\nmemory-bytes = 100\nthreads = 2\noutstanding-calls = 2\n",
        pin(&image),
        entries.join(", "),
        line(&exported),
        needs.join(", ")
    );
    let mut bundles: Vec<Vec<u8>> = imports
        .iter()
        .map(|(service, name)| bundle(name, &contract(service, name).1.version))
        .collect();
    bundles.push(bundle("files", "0.4.0"));
    pack(&image, manifest.as_bytes(), &bundles)
}

const POLICY: &str = "id = 'desktop'\napprove = [{ role = 'os.files#Files', target = 'os.process#Process', action = 'Inspect' }, { role = 'os.files#Files', target = 'os.loader#Loader', action = 'Load' }]\nfacilities = []\n";

#[test]
fn b05_a_provider_calls_the_kernel_and_the_loader_before_it_is_ready() {
    let mut controller =
        Controller::new(PROFILE, POLICY, CATALOG).unwrap_or_else(|_| std::process::abort());
    let seed = artifact(
        &[
            ("os.process#Process", "process"),
            ("os.loader#Loader", "loader"),
        ],
        0,
    );
    let large = STANDARD.encode(artifact(&[], 4 << 20));
    let mut platform = Fake::default();
    platform.traps.push_back((
        "os:process/process@0.4.1".into(),
        "Inspect".into(),
        r#"{"target":"$thread"}"#.into(),
    ));
    platform.traps.push_back((
        "os:loader/loader@0.4.0".into(),
        "Load".into(),
        format!(r#"{{"artifact":"{large}"}}"#),
    ));
    let role = contract("os.files#Files", "files").1;
    let plan = Plan {
        profile: "browser-component".into(),
        roles: vec![role],
        choices: vec![],
        seeds: vec![seed],
        policy: "desktop".into(),
    };
    let epoch = controller.start(&plan, &mut platform);
    assert!(epoch.is_ok(), "{epoch:?}");
    assert_eq!(
        platform.answers.first().map(String::as_str),
        Some(r#"{"ok":{"state":"WAITING"}}"#)
    );
    assert!(
        platform
            .answers
            .get(1)
            .is_some_and(|answer| answer.starts_with(r#"{"ok":{"module":"sha256:"#)),
        "{:?}",
        platform.answers.get(1).map(|answer| answer.get(..80))
    );
    assert_eq!(controller.loader.staged.len(), 2);
    assert_eq!(platform.domains, 1);
}

#[test]
fn b04_two_candidates_without_a_choice_conflict_and_a_choice_starts_only_that_one() {
    let mut controller =
        Controller::new(PROFILE, POLICY, CATALOG).unwrap_or_else(|_| std::process::abort());
    let seeds = vec![artifact(&[], 0), artifact(&[], 64)];
    let role = contract("os.files#Files", "files").1;
    let mut plan = Plan {
        profile: "browser-component".into(),
        roles: vec![role.clone()],
        choices: vec![],
        seeds,
        policy: "desktop".into(),
    };
    let mut platform = Fake::default();
    let refused = controller.start(&plan, &mut platform);
    assert!(
        matches!(&refused, Err(os_kernel::Error::Rejected(rejected)) if rejected.reason == os_kernel::Reason::Conflict),
        "{refused:?}"
    );
    assert!(controller.loader.instances.is_empty());
    let chosen = controller
        .loader
        .inspect(plan.seeds.get(1).map(Vec::as_slice).unwrap_or_default())
        .map(|(module, _, _)| module)
        .unwrap_or_default();
    plan.choices = vec![os_contracts::os::types::types::Choice {
        role,
        artifact: chosen.clone(),
    }];
    let started = controller.start(&plan, &mut platform);
    assert!(started.is_ok(), "{started:?}");
    let modules: Vec<&str> = controller
        .loader
        .instances
        .values()
        .map(|instance| instance.module.as_str())
        .collect();
    assert_eq!(modules, [chosen.as_str()]);
}

#[test]
fn f04_d02_a_role_is_filled_by_contract_whatever_its_package_is_called() {
    let mut controller =
        Controller::new(PROFILE, POLICY, CATALOG).unwrap_or_else(|_| std::process::abort());
    let seed = named("a-differently-named-file-server", &[], 0);
    let module = controller
        .loader
        .inspect(&seed)
        .map(|(_, manifest, _)| manifest.name)
        .unwrap_or_default();
    assert_eq!(module, "a-differently-named-file-server");
    let plan = Plan {
        profile: "browser-component".into(),
        roles: vec![contract("os.files#Files", "files").1],
        choices: vec![],
        seeds: vec![seed],
        policy: "desktop".into(),
    };
    let started = controller.start(&plan, &mut Fake::default());
    assert!(started.is_ok(), "{started:?}");
    assert_eq!(controller.loader.instances.len(), 1);
}

/// The answers to Loader.Inspect traps, of the seed and then of the seed with one image byte flipped, made by a Files
/// provider started under this policy.
fn inspected(policy: &str) -> Vec<serde_json::Value> {
    let mut controller =
        Controller::new(PROFILE, policy, CATALOG).unwrap_or_else(|_| std::process::abort());
    let seed = artifact(&[("os.loader#Loader", "loader")], 0);
    let mut platform = Fake::default();
    platform.traps.push_back((
        "os:loader/loader@0.4.0".into(),
        "Inspect".into(),
        format!(r#"{{"artifact":"{}"}}"#, STANDARD.encode(&seed)),
    ));
    let mut damaged = seed.clone();
    if let Some(byte) = damaged.get_mut(seed.len() / 4) {
        *byte ^= 1;
    }
    platform.traps.push_back((
        "os:loader/loader@0.4.0".into(),
        "Inspect".into(),
        format!(r#"{{"artifact":"{}"}}"#, STANDARD.encode(&damaged)),
    ));
    let plan = Plan {
        profile: "browser-component".into(),
        roles: vec![contract("os.files#Files", "files").1],
        choices: vec![],
        seeds: vec![seed],
        policy: "desktop".into(),
    };
    let epoch = controller.start(&plan, &mut platform);
    assert!(epoch.is_ok(), "{epoch:?}");
    platform
        .answers
        .iter()
        .map(|answer| serde_json::from_str(answer).unwrap_or_default())
        .collect()
}

#[test]
fn s02_a_process_inspects_through_the_loader_only_with_an_approved_need_and_damage_is_invalid() {
    let denied = inspected(POLICY);
    assert_eq!(denied.len(), 2);
    assert!(
        denied
            .iter()
            .all(|answer| answer["err"]["rejected"]["reason"] == "DENIED"),
        "{denied:?}"
    );
    let approved = POLICY.replace(
        "action = 'Load' }",
        "action = 'Load' }, { role = 'os.files#Files', target = 'os.loader#Loader', action = 'Inspect' }",
    );
    let answers = inspected(&approved);
    let answer = answers.first().cloned().unwrap_or_default();
    let damaged = answers.get(1).cloned().unwrap_or_default();
    assert_eq!(damaged["err"]["rejected"]["reason"], "INVALID", "{damaged}");
    let manifest = &answer["ok"]["manifest"];
    assert!(
        answer["ok"]["module"]
            .as_str()
            .is_some_and(|module| module.starts_with("sha256:")),
        "{answer}"
    );
    assert_eq!(manifest["name"], "files");
    assert!(
        manifest["imagePin"]
            .as_str()
            .is_some_and(|pin| pin.starts_with("sha256:"))
    );
    assert_eq!(manifest["imports"][0]["alias"], "os:loader/loader@0.4.0");
    assert_eq!(manifest["imports"][0]["optional"], false);
    assert_eq!(manifest["exports"][0]["service"], "os.files#Files");
    assert_eq!(manifest["needs"][1]["action"], "Inspect");
    assert_eq!(manifest["limits"]["outstandingCalls"], 2);
    assert_eq!(manifest["limits"]["memoryBytes"], 100);
}
