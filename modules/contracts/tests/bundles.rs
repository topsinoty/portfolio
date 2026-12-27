use std::collections::BTreeSet;
use std::path::Path;

use serde_json::Value;
use sha2::{Digest, Sha256};

fn contracts() -> std::path::PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../os/share/contracts")
}

/// Every shape ID a model points at, through members, inputs, outputs, operations and errors.
fn targets(value: &Value, found: &mut BTreeSet<String>) {
    match value {
        Value::Object(map) => {
            if let Some(Value::String(target)) = map.get("target") {
                found.insert(target.clone());
            }
            map.values().for_each(|inner| targets(inner, found));
        }
        Value::Array(items) => items.iter().for_each(|inner| targets(inner, found)),
        _ => {}
    }
}

#[test]
fn c05_c07_every_bundle_is_closed_over_its_shapes_and_its_catalog_pin_is_its_bytes() {
    let catalog: Value = serde_json::from_slice(
        &std::fs::read(contracts().join("catalog.json")).unwrap_or_default(),
    )
    .unwrap_or_default();
    let releases = catalog.as_array().cloned().unwrap_or_default();
    assert!(releases.len() > 10);
    for release in releases {
        let text = |key: &str| {
            release
                .get(key)
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_owned()
        };
        let (service, version) = (text("service"), text("version"));
        let interface = text("interface");
        let name = interface
            .split(['/', ':'])
            .nth(1)
            .unwrap_or_default()
            .to_owned();
        let bytes = std::fs::read(contracts().join(format!("bundles/{name}@{version}.json")))
            .unwrap_or_default();
        let digest = Sha256::digest(&bytes);
        let pin = format!(
            "sha256:{}",
            digest
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<String>()
        );
        assert_eq!(pin, text("pin"), "{service}");
        let bundle: Value = serde_json::from_slice(&bytes).unwrap_or_default();
        let shapes = bundle
            .get("shapes")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        assert!(shapes.contains_key(&service), "{service}");
        let mut found = BTreeSet::new();
        targets(&Value::Object(shapes.clone()), &mut found);
        let missing: Vec<&String> = found
            .iter()
            .filter(|target| !target.starts_with("smithy.api#") && !shapes.contains_key(*target))
            .collect();
        assert!(missing.is_empty(), "{service} lacks {missing:?}");
    }
}
