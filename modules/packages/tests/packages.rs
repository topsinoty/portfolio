use os_contracts::os::types::types::{Error, Reason};
use os_packages::records::{INSTALLED, describe, install, list, remove, start};

mod support;
use support::Fake;

fn reason<T: std::fmt::Debug>(result: Result<T, Error>) -> Option<Reason> {
    match result {
        Err(Error::Rejected(rejected)) => Some(rejected.reason),
        _ => None,
    }
}

#[test]
fn s02_the_same_bytes_twice_keep_one_record_without_executing() {
    let mut host = Fake::default();
    let bytes = host.artifact("app", &[]);
    assert_eq!(
        install(&mut host, &bytes).ok().as_deref(),
        Some("sha256:app")
    );
    let stored = host.stored.clone();
    assert_eq!(
        install(&mut host, &bytes).ok().as_deref(),
        Some("sha256:app")
    );
    assert_eq!(host.stored, stored);
    assert_eq!(list(&mut host).ok(), Some(vec!["sha256:app".to_owned()]));
    assert_eq!(host.calls.iter().filter(|call| **call == "put").count(), 1);
    assert!(
        host.calls
            .iter()
            .all(|call| ["inspect", "get", "put"].contains(call)),
        "{:?}",
        host.calls
    );
    assert!(host.staged.is_empty() && host.live.is_empty());
}

#[test]
fn s02_a_damaged_byte_is_invalid_and_changes_nothing() {
    let mut host = Fake::default();
    let bytes = host.artifact("app", &[]);
    assert!(install(&mut host, &bytes).is_ok());
    let stored = host.stored.clone();
    let mut damaged = bytes.clone();
    if let Some(byte) = damaged.last_mut() {
        *byte ^= 1;
    }
    assert_eq!(reason(install(&mut host, &damaged)), Some(Reason::Invalid));
    assert_eq!(host.stored, stored);
    assert_eq!(host.calls.iter().filter(|call| **call == "put").count(), 1);
}

#[test]
fn s02_an_interrupted_retention_leaves_no_record() {
    let mut host = Fake::default();
    let bytes = host.artifact("app", &[]);
    host.refuse_put = true;
    assert_eq!(reason(install(&mut host, &bytes)), Some(Reason::Exhausted));
    host.refuse_put = false;
    assert_eq!(list(&mut host).ok(), Some(vec![]));
}

#[test]
fn s03_installed_ids_are_sorted_and_describe_returns_the_verified_manifest() {
    let mut host = Fake::default();
    for name in ["b", "c", "a"] {
        let bytes = host.artifact(name, &[]);
        assert!(install(&mut host, &bytes).is_ok());
    }
    assert_eq!(
        list(&mut host).ok(),
        Some(vec![
            "sha256:a".into(),
            "sha256:b".into(),
            "sha256:c".into()
        ])
    );
    let expected = host
        .verified
        .values()
        .find(|(id, _)| id == "sha256:b")
        .cloned();
    assert_eq!(
        describe(&mut host, "sha256:b").ok(),
        expected.map(|(_, manifest)| manifest)
    );
    assert_eq!(
        reason(describe(&mut host, "sha256:none")),
        Some(Reason::Missing)
    );
    host.verified.clear();
    assert_eq!(
        reason(describe(&mut host, "sha256:b")),
        Some(Reason::Invalid)
    );
}

#[test]
fn s03_start_with_a_missing_dependency_keeps_the_installation_and_a_retry_succeeds() {
    let mut host = Fake::default();
    let app = host.artifact("app", &["dep"]);
    let dep = host.artifact("dep", &[]);
    assert!(install(&mut host, &app).is_ok());
    assert_eq!(
        reason(start(&mut host, "sha256:app")),
        Some(Reason::Missing)
    );
    assert_eq!(list(&mut host).ok(), Some(vec!["sha256:app".to_owned()]));
    assert!(install(&mut host, &dep).is_ok());
    assert_eq!(
        start(&mut host, "sha256:dep").ok().as_deref(),
        Some("instance:sha256:dep")
    );
    assert_eq!(
        start(&mut host, "sha256:app").ok().as_deref(),
        Some("instance:sha256:app")
    );
    assert_eq!(
        reason(start(&mut host, "sha256:none")),
        Some(Reason::Missing)
    );
}

#[test]
fn s03_remove_refuses_live_use_and_releases_the_contents_after_stop() {
    let mut host = Fake::default();
    let app = host.artifact("app", &[]);
    let other = host.artifact("other", &[]);
    assert!(install(&mut host, &app).is_ok() && install(&mut host, &other).is_ok());
    assert!(start(&mut host, "sha256:app").is_ok());
    let stored = host.stored.clone();
    assert_eq!(reason(remove(&mut host, "sha256:app")), Some(Reason::Busy));
    assert_eq!(host.stored, stored);
    host.stop("sha256:app");
    assert!(remove(&mut host, "sha256:app").is_ok());
    assert!(remove(&mut host, "sha256:other").is_ok());
    assert!(host.staged.is_empty());
    assert_eq!(list(&mut host).ok(), Some(vec![]));
    let left = host.stored.get(INSTALLED).cloned().unwrap_or_default();
    assert!(left.len() < 4, "{}", String::from_utf8_lossy(&left));
    assert_eq!(
        reason(remove(&mut host, "sha256:app")),
        Some(Reason::Missing)
    );
    assert_eq!(
        reason(start(&mut host, "sha256:app")),
        Some(Reason::Missing)
    );
}

#[test]
fn s03_start_refuses_retained_bytes_of_another_module() {
    let mut host = Fake::default();
    let app = host.artifact("app", &[]);
    let other = host.artifact("other", &[]);
    assert!(install(&mut host, &app).is_ok() && install(&mut host, &other).is_ok());
    let text = String::from_utf8(host.stored.get(INSTALLED).cloned().unwrap_or_default())
        .unwrap_or_default();
    let records: std::collections::BTreeMap<String, String> =
        serde_json::from_str(&text).unwrap_or_default();
    let swapped = serde_json::json!({ "sha256:app": records.get("sha256:other") });
    host.stored
        .insert(INSTALLED.into(), swapped.to_string().into_bytes());
    assert_eq!(
        reason(start(&mut host, "sha256:app")),
        Some(Reason::Invalid)
    );
    assert!(host.live.is_empty());
}
