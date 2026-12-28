use os_contracts::os::types::types::Reason;
use os_contracts::rejected;
use os_files::store::decode;

#[test]
fn s08_a_stored_tree_with_a_missing_directory_or_an_unresolved_path_is_refused() {
    for stored in [r#"{"/home/x":"AA=="}"#, r#"{"/":null,"/a/../b":null}"#] {
        assert_eq!(
            decode(stored.as_bytes()),
            Err(rejected(Reason::Invalid)),
            "{stored}"
        );
    }
}
