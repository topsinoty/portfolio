use os_contracts::os::types::types::{Error, Reason};
use os_files::store::{decode, encode, retained, revision};
use os_files::tree::{Tree, resolve};

fn reason<T: std::fmt::Debug>(result: Result<T, Error>) -> Option<Reason> {
    match result {
        Err(Error::Rejected(rejected)) => Some(rejected.reason),
        _ => None,
    }
}

#[test]
fn s07_paths_resolve_dots_and_separators_inside_the_root() {
    assert_eq!(
        resolve("/home", "./a//b/../c").ok().as_deref(),
        Some("/home/a/c")
    );
    assert_eq!(resolve("/home", "/").ok().as_deref(), Some("/"));
    assert_eq!(reason(resolve("/", "..")), Some(Reason::Denied));
}

#[test]
fn s06_write_needs_an_existing_directory_and_list_is_in_byte_order() {
    let mut tree = Tree::default();
    assert_eq!(
        reason(tree.write("/missing/a", b"x".to_vec())),
        Some(Reason::Missing)
    );
    assert_eq!(
        reason(tree.write("/home", b"x".to_vec())),
        Some(Reason::Conflict)
    );
    for name in ["b", "B", "a"] {
        assert!(
            tree.write(&format!("/home/{name}"), name.as_bytes().to_vec())
                .is_ok()
        );
    }
    assert_eq!(
        reason(tree.write("/home/a/b", b"x".to_vec())),
        Some(Reason::Invalid)
    );
    let names: Vec<String> = tree
        .list("/home")
        .unwrap_or_default()
        .into_iter()
        .map(|entry| entry.name)
        .collect();
    assert_eq!(names, ["B", "a", "b"]);
    assert_eq!(tree.stat("/home").ok(), Some((true, 0)));
    assert_eq!(tree.stat("/home/a").ok(), Some((false, 1)));
    assert_eq!(tree.read("/home/b").ok(), Some(b"b".to_vec()));
}

#[test]
fn s08_a_stored_tree_round_trips_and_a_damaged_one_is_refused() {
    let mut tree = Tree::default();
    assert!(tree.write("/home/note", vec![0, 255]).is_ok());
    let bytes = encode(&tree);
    assert_eq!(decode(&bytes).ok(), Some(tree.clone()));
    assert_eq!(revision(&bytes), revision(&encode(&tree)));
    assert_eq!(retained(&bytes, &revision(&bytes)).ok(), Some(tree.clone()));
    assert_eq!(
        reason(retained(&encode(&Tree::default()), &revision(&bytes))),
        Some(Reason::Invalid)
    );
    assert_eq!(
        reason(decode(br#"{"/home/x":"AA=="}"#)),
        Some(Reason::Invalid)
    );
    assert_eq!(
        reason(decode(br#"{"/":null,"/a/../b":null}"#)),
        Some(Reason::Invalid)
    );
}
