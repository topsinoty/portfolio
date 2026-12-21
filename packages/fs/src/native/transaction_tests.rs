use crate::{Effect, Files, IndexedFile, Message, State};
use serde_bytes::ByteBuf;
use topsi_core::Package;

#[test]
fn transaction_edits_and_reads_are_owned_by_the_filesystem_package() {
    let mut fs = Files::new(State {
        index: vec![IndexedFile {
            path: "/base".into(),
            size: 3,
        }],
        directories: vec![],
        changes: vec![],
        revision: 0,
        read_only: false,
        error: None,
    })
    .unwrap();
    let begun = fs
        .step(Message::BeginTransaction {
            id: 7,
            revision: 0,
            entries: vec![("/base".into(), ByteBuf::from(b"old".to_vec()))],
        })
        .unwrap();
    assert!(matches!(
        begun.as_slice(),
        [Effect::TransactionBegun { id: 7 }]
    ));
    fs.step(Message::WriteTransaction {
        id: 7,
        path: "/base".into(),
        value: ByteBuf::from(b"new".to_vec()),
    })
    .unwrap();
    let value = fs
        .step(Message::ReadTransaction {
            id: 7,
            path: "/base".into(),
        })
        .unwrap();
    assert!(
        matches!(value.as_slice(), [Effect::TransactionValue { value: Some(bytes), .. }] if bytes.as_ref() == b"new")
    );
    let edits = fs.step(Message::TakeTransaction { id: 7 }).unwrap();
    assert!(
        matches!(edits.as_slice(), [Effect::TransactionEdits { revision: 0, edits, .. }] if edits.len() == 1)
    );
}
