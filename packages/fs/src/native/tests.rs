use crate::model::{Change, Edit, IndexedFile, Operation};
use crate::tree::Tree;
use crate::volume::Volume;

#[test]
fn moved_base_files_cannot_be_committed_with_partial_bytes() {
    let source = IndexedFile {
        path: "/dir/file".into(),
        size: 2,
    };
    let tree = Tree::new(vec![source], vec![]).unwrap();
    let mut fs = Volume::new(tree, vec![], 3, false).unwrap();
    let rename = || {
        Edit::Move(Operation::Rename {
            path: "/dir".into(),
            to: "/other".into(),
        })
    };
    fs.stage(3, vec![rename()]).unwrap();
    assert_eq!(fs.fill("/other/file", vec![1]), Err("SIZE_MISMATCH"));
    assert_eq!(fs.finish(true), Err("INCOMPLETE_COPY"));
    assert_eq!(fs.revision, 3);
    assert!(fs.changes(false).unwrap().is_empty());
    let copies = fs.stage(3, vec![rename()]).unwrap();
    assert_eq!(copies[0].source, "/dir/file");
    fs.fill(&copies[0].path, vec![1, 2]).unwrap();
    assert_eq!(fs.finish(true), Ok(4));
    assert_eq!(
        fs.changes(false).unwrap().last(),
        Some(&Change::Write {
            path: "/other/file".into(),
            value: vec![1, 2],
        })
    );
}

#[test]
fn a_malformed_overlay_cannot_orphan_a_readable_file() {
    let source = IndexedFile {
        path: "/a/child".into(),
        size: 0,
    };
    let tree = Tree::new(vec![source], vec![]).unwrap();
    let overlay = vec![Change::Remove { path: "/a".into() }];
    assert_eq!(tree.hydrate(overlay).unwrap_err(), "INVALID_OVERLAY");
}
