use std::collections::BTreeMap;

use os_authorization::decide::{admit, rules, withdrawable};
use os_contracts::os::types::types::Right;

fn right(subject: &str, action: &str) -> Right {
    Right {
        subject: subject.into(),
        target: "os.files#Files".into(),
        action: action.into(),
    }
}

#[test]
fn s04_i02_only_the_subject_may_request_and_only_ruled_rights_are_approved() {
    let rules = rules(include_str!("../rules.toml")).unwrap_or_default();
    assert_eq!(admit(&rules, "p1", &right("p1", "Read")).ok(), Some(true));
    assert_eq!(
        admit(&rules, "p1", &right("p1", "Restore")).ok(),
        Some(false)
    );
    assert!(admit(&rules, "p2", &right("p1", "Read")).is_err());
    assert!(
        rules
            .iter()
            .all(|(target, _)| !target.starts_with("os.kernel"))
    );
}

#[test]
fn s04_only_the_holder_may_withdraw_a_grant() {
    let issued = BTreeMap::from([("g1".to_owned(), "p1".to_owned())]);
    assert!(withdrawable(&issued, "p1", "g1").is_ok());
    assert!(withdrawable(&issued, "p2", "g1").is_err());
    assert!(withdrawable(&issued, "p1", "g2").is_err());
}

#[test]
fn s04_malformed_rules_fail_closed() {
    assert!(rules("allow = [{ target = 'x' }]").is_err());
    assert!(rules("deny = []").is_err());
}
