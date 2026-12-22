use crate::settings::merge;
use crate::{Config, Desktop, Effect, Message, Modifier, PickerSettings, WmSettings};
use std::collections::BTreeMap;
use topsi_core::Package;
use topsi_core::system::{Call, DirectoryEntry, Kind, Reply};

const SYSTEM: &str = "/etc/wm.toml";
const USER: &str = "/home/visitor/.config/wm.toml";
const DEFAULTS: &str = "gap = 12\nmin_width = 760\n\n[keys]\nmodifier = \"Alt\"\n";

fn run(files: &[(&str, &str)], desktop: &mut Desktop, message: Message) -> Vec<Effect> {
    let files: BTreeMap<_, _> = files.iter().copied().collect();
    let mut queue = desktop.step(message).unwrap();
    let mut done = Vec::new();
    while let Some(effect) = queue.pop() {
        let Effect::Call { request, call } = effect else {
            done.push(effect);
            continue;
        };
        let answer = match call {
            Call::Read { path } => files
                .get(path.as_str())
                .map(|text| Reply::Bytes(text.as_bytes().to_vec().into()))
                .ok_or("NOT_FOUND"),
            Call::List { path } => {
                let prefix = format!("{path}/");
                let mut names = BTreeMap::new();
                for file in files.keys().filter_map(|key| key.strip_prefix(&prefix)) {
                    let (name, kind) = match file.split_once('/') {
                        Some((folder, _)) => (folder, Kind::Directory),
                        None => (file, Kind::File),
                    };
                    names.insert(name.to_string(), kind);
                }
                let entries = names
                    .into_iter()
                    .map(|(name, kind)| DirectoryEntry {
                        name,
                        kind,
                        size: 0,
                    })
                    .collect();
                Ok(Reply::Entries(entries))
            }
            _ => Err("UNSUPPORTED"),
        };
        let next = match answer {
            Ok(reply) => Message::Replied { request, reply },
            Err(error) => Message::Failed {
                request,
                error: error.into(),
            },
        };
        queue.extend(desktop.step(next).unwrap());
    }
    done
}

fn desktop() -> Desktop {
    Desktop::new(Config {
        home: "/home/visitor".into(),
    })
    .unwrap()
}

fn load(
    files: &[(&str, &str)],
    desktop: &mut Desktop,
) -> (WmSettings, PickerSettings, Vec<String>) {
    match run(files, desktop, Message::Load).pop() {
        Some(Effect::Settings {
            wm,
            picker,
            problems,
        }) => (wm, picker, problems),
        other => panic!("{other:?}"),
    }
}

#[test]
fn shortcuts_consume_only_matching_keys_and_order_window_and_focus_actions() {
    use crate::{Direction, Shortcut::*};
    let mut desktop = desktop();
    let mut press = |key: &str, modified, repeat, focused| {
        let effects = desktop
            .step(Message::Shortcut {
                key: key.into(),
                modified,
                repeat,
                focused,
            })
            .unwrap();
        match effects.as_slice() {
            [] => None,
            [Effect::Shortcut { actions }] => Some(actions.clone()),
            _ => panic!("{effects:?}"),
        }
    };
    assert_eq!(press("Enter", false, false, None), None);
    assert_eq!(press("Enter", true, true, None), None);
    assert_eq!(press("x", true, false, None), None);
    assert_eq!(press("q", true, false, None), Some(vec![]));
    for (key, actions) in [
        ("Enter", vec![OpenTerminal]),
        (" ", vec![Search]),
        ("Q", vec![Close { id: 8 }]),
        ("1", vec![SwitchWorkspace { workspace: 1 }, FocusPage]),
        ("2", vec![SwitchWorkspace { workspace: 2 }, FocusWindow]),
        (
            "ArrowLeft",
            vec![
                FocusToward {
                    direction: Direction::Left,
                },
                FocusWindow,
            ],
        ),
    ] {
        assert_eq!(press(key, true, false, Some(8)), Some(actions));
    }
}

#[test]
fn tables_merge_by_key_and_lists_replace() {
    let base = toml::from_str("list = [1, 2]\n[keys]\na = 1\nb = 2\n").unwrap();
    let change = toml::from_str("list = [9]\n[keys]\nb = 3\n").unwrap();
    let expected: toml::Value = toml::from_str("list = [9]\n[keys]\na = 1\nb = 3\n").unwrap();
    assert_eq!(merge(base, change), expected);
}

#[test]
fn user_settings_override_the_system_file() {
    let user = "gap = 20\n[keys]\nmodifier = \"Control\"\n";
    let (wm, _, problems) = load(&[(SYSTEM, DEFAULTS), (USER, user)], &mut desktop());
    assert!(problems.is_empty(), "{problems:?}");
    assert_eq!(
        (wm.gap, wm.min_width, wm.keys.modifier),
        (20, 760, Modifier::Control)
    );
}

#[test]
fn a_bad_value_keeps_the_last_good_settings_and_names_the_file_and_line() {
    let mut desktop = desktop();
    load(&[(USER, "gap = 8\n")], &mut desktop);
    let (wm, _, problems) = load(
        &[(SYSTEM, DEFAULTS), (USER, "# mine\ngap = 500\n")],
        &mut desktop,
    );
    assert_eq!(wm.gap, 8);
    assert!(
        problems[0].starts_with(&format!("{USER}:2: gap")),
        "{problems:?}"
    );
    let (_, _, problems) = load(&[(USER, "gap = = 1")], &mut desktop);
    assert_eq!(problems.len(), 1);
    assert!(problems[0].starts_with(USER), "{problems:?}");
}

#[test]
fn settings_can_never_add_unknown_keys() {
    let (wm, _, problems) = load(&[(USER, "grant = true\n")], &mut desktop());
    assert_eq!(problems.len(), 1);
    assert_eq!(wm.gap, 12);
}

#[test]
fn the_file_walk_skips_hidden_and_kernel_paths() {
    let files = [
        ("/home/visitor/a.txt", "a"),
        ("/home/visitor/.secret", "s"),
        ("/home/visitor/sub/b.txt", "b"),
    ];
    let roots = vec!["/home/visitor".into()];
    let effects = run(&files, &mut desktop(), Message::Walk { id: 7, roots });
    let [Effect::Found { id: 7, paths }] = effects.as_slice() else {
        panic!("{effects:?}")
    };
    assert_eq!(paths, &["/home/visitor/a.txt", "/home/visitor/sub/b.txt"]);
}
