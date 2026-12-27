use os_contracts::os::types::types::{Contract, Snapshot, Terminal, Window};
use os_session::record::{commit, read};

fn snapshot(focused: &str) -> Snapshot {
    let role = Contract {
        service: "demo#Shell".into(),
        version: "1".into(),
        pin: "sha256:0".into(),
    };
    let window = Window {
        key: "a".into(),
        role,
        x: -4,
        y: 8,
        width: 640,
        height: 480,
        minimized: true,
    };
    let terminal = Terminal {
        window_key: "a".into(),
        cwd: "/home".into(),
        transcript: "$ ls\n".into(),
        input: "ec".into(),
    };
    Snapshot {
        revision: String::new(),
        files_revision: "stale".into(),
        windows: vec![window],
        terminals: vec![terminal],
        focused: Some(focused.into()),
    }
}

#[test]
fn s11_d03_a_commit_keeps_every_field_and_binds_the_checkpoint() {
    let bytes = commit(snapshot("a"), "sha256:files".into()).unwrap_or_default();
    let restored = read(&bytes);
    assert!(restored.is_ok(), "{restored:?}");
    let restored = restored.unwrap_or_else(|_| snapshot("a"));
    assert_eq!(restored.files_revision, "sha256:files");
    assert!(restored.revision.starts_with("sha256:"));
    assert_eq!(
        Snapshot {
            revision: String::new(),
            files_revision: "stale".into(),
            ..restored
        },
        snapshot("a")
    );
}

#[test]
fn s11_d04_an_incomplete_or_damaged_record_is_refused() {
    assert!(commit(snapshot("missing"), "sha256:files".into()).is_err());
    let bytes = commit(snapshot("a"), "sha256:files".into()).unwrap_or_default();
    assert!(read(bytes.get(..bytes.len() / 2).unwrap_or_default()).is_err());
    let text = String::from_utf8(bytes).unwrap_or_default();
    assert!(read(text.replace("640", "641").as_bytes()).is_err());
}
