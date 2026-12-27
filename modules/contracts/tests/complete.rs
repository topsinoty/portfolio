use os_contracts::complete;
use os_contracts::os::types::types::{Contract, Terminal, Window};

fn window(key: &str) -> Window {
    let role = Contract {
        service: "demo#Shell".into(),
        version: "1".into(),
        pin: "sha256:0".into(),
    };
    Window {
        key: key.into(),
        role,
        x: 0,
        y: 0,
        width: 640,
        height: 480,
        minimized: false,
    }
}

fn terminal(key: &str) -> Terminal {
    Terminal {
        window_key: key.into(),
        cwd: "/".into(),
        transcript: String::new(),
        input: String::new(),
    }
}

#[test]
fn s12_only_a_complete_frame_is_presented() {
    let windows = [window("a"), window("b")];
    assert!(complete(&windows, &[terminal("a")], Some(&"b".to_owned())).is_ok());
    assert!(complete(&[window("a"), window("a")], &[], None).is_err());
    assert!(complete(&windows, &[terminal("c")], None).is_err());
    assert!(complete(&windows, &[terminal("a"), terminal("a")], None).is_err());
    assert!(complete(&windows, &[], Some(&"c".to_owned())).is_err());
}
