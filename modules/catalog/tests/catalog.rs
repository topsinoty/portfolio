use os_catalog::{get, list, releases};
use os_contracts::os::types::types::Contract;
use os_contracts::{Reason, rejected};

fn contract(service: &str, version: &str, pin: &str) -> Contract {
    Contract {
        service: service.into(),
        version: version.into(),
        pin: pin.into(),
    }
}

#[test]
fn s01_list_enumerates_visible_triples_in_lexical_service_version_pin_order() {
    let shuffled = [
        (contract("os.b#B", "0.10.0", "sha256:1"), &b"b"[..]),
        (contract("os.a#A", "0.4.0", "sha256:2"), &b"a2"[..]),
        (contract("os.b#B", "0.9.0", "sha256:0"), &b"b"[..]),
        (contract("os.a#A", "0.4.0", "sha256:1"), &b"a1"[..]),
    ];
    assert_eq!(
        list(&shuffled),
        [
            contract("os.a#A", "0.4.0", "sha256:1"),
            contract("os.a#A", "0.4.0", "sha256:2"),
            contract("os.b#B", "0.10.0", "sha256:1"),
            contract("os.b#B", "0.9.0", "sha256:0"),
        ]
    );
}

#[test]
fn s01_list_shows_exactly_the_releases_the_deployment_trusts() {
    let trusted: Vec<serde_json::Value> =
        serde_json::from_str(include_str!("../../../os/share/contracts/catalog.json"))
            .unwrap_or_default();
    let mut expected: Vec<Contract> = trusted
        .iter()
        .map(|entry| {
            let field = |key: &str| {
                entry
                    .get(key)
                    .and_then(|value| value.as_str())
                    .unwrap_or("")
            };
            contract(field("service"), field("version"), field("pin"))
        })
        .collect();
    expected.sort_by(|left, right| {
        (&left.service, &left.version, &left.pin).cmp(&(&right.service, &right.version, &right.pin))
    });
    assert!(!expected.is_empty());
    assert_eq!(list(&releases()), expected);
}

#[test]
fn s01_get_returns_the_admitted_bundle_bytes_whose_pin_is_the_catalog_pin() {
    let bundles =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../os/share/contracts/bundles");
    let trusted = releases();
    assert!(!trusted.is_empty());
    for (release, _) in &trusted {
        let bytes = get(&trusted, release);
        assert_eq!(
            bytes.as_ref().map(|found| os_loader::pin(found)).ok(),
            Some(release.pin.clone())
        );
        let on_disk = std::fs::read_dir(&bundles)
            .into_iter()
            .flatten()
            .flatten()
            .map(|entry| std::fs::read(entry.path()).unwrap_or_default())
            .any(|file| Ok(&file) == bytes.as_ref());
        assert!(on_disk, "{}", release.service);
    }
}

#[test]
fn s01_get_needs_no_provider_of_the_contract_it_returns() {
    let trusted = releases();
    let supervisor = trusted
        .iter()
        .map(|(release, _)| release)
        .find(|release| release.service == "os.supervisor#Supervisor");
    let bytes = supervisor.map(|release| get(&trusted, release));
    assert!(matches!(bytes, Some(Ok(found)) if !found.is_empty()));
}

#[test]
fn s01_get_refuses_an_untrusted_triple_with_missing() {
    let trusted = releases();
    let Some((known, _)) = trusted.first() else {
        return assert!(!trusted.is_empty());
    };
    let wrong_pin = contract(&known.service, &known.version, "sha256:00");
    let wrong_version = contract(&known.service, "9.9.9", &known.pin);
    let unknown = contract("os.none#None", &known.version, &known.pin);
    for asked in [wrong_pin, wrong_version, unknown] {
        assert_eq!(get(&trusted, &asked), Err(rejected(Reason::Missing)));
    }
}

#[test]
fn s01_get_refuses_a_malformed_triple_with_invalid() {
    let trusted = releases();
    let Some((known, _)) = trusted.first() else {
        return assert!(!trusted.is_empty());
    };
    for asked in [
        contract("", &known.version, &known.pin),
        contract(&known.service, "", &known.pin),
        contract(&known.service, &known.version, ""),
    ] {
        assert_eq!(get(&trusted, &asked), Err(rejected(Reason::Invalid)));
    }
}
