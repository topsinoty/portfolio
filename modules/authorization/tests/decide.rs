use os_authorization::decide::rules;

#[test]
fn s04_malformed_rules_fail_closed() {
    assert!(rules("allow = [{ target = 'x' }]").is_err());
    assert!(rules("deny = []").is_err());
}
