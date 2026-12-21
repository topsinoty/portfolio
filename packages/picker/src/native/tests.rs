use crate::{Config, Effect, Entry, Message, Picker, format_recent, match_positions, parse_recent};
use topsi_core::Package;

fn entry(label: &str, kind: &str) -> Entry {
    Entry {
        value: label.into(),
        label: label.into(),
        kind: kind.into(),
        description: None,
    }
}

fn picker(entries: Vec<Entry>, recent: &str) -> Picker {
    Picker::new(Config {
        entries,
        recent: recent.into(),
    })
    .unwrap()
}

fn filter(picker: &mut Picker, query: &str) -> Vec<(String, Vec<usize>)> {
    let message = Message::Filter {
        query: query.into(),
        limit: 50,
    };
    match picker.step(message).unwrap().remove(0) {
        Effect::Matches { matches } => matches
            .into_iter()
            .map(|found| (found.entry.value, found.positions))
            .collect(),
        other => panic!("{other:?}"),
    }
}

fn entries() -> Vec<Entry> {
    vec![
        entry("/srv/site/content/site.json", "file"),
        entry("site", "command"),
        entry("/home/visitor/notes.txt", "file"),
        entry("terminal", "app"),
    ]
}

#[test]
fn letters_must_appear_in_order_and_spaces_are_ignored() {
    assert_eq!(match_positions("terminal", "tml"), Some(vec![0, 3, 7]));
    assert_eq!(match_positions("terminal", "t m"), Some(vec![0, 3]));
    assert_eq!(match_positions("terminal", "mt"), None);
}

#[test]
fn tighter_matches_rank_first_and_recent_use_breaks_ties() {
    let values: Vec<String> = filter(&mut picker(entries(), ""), "site")
        .into_iter()
        .map(|(value, _)| value)
        .collect();
    assert_eq!(values[..2], ["site", "/srv/site/content/site.json"]);
    let alpha = vec![entry("alpha.txt", "file"), entry("alpha.md", "file")];
    let ranked = filter(&mut picker(alpha, "9\talpha.txt"), "alpha");
    assert_eq!(ranked[0].0, "alpha.txt");
}

#[test]
fn the_match_positions_use_the_tightest_window() {
    let found = filter(&mut picker(vec![entry("a_x_ab", "file")], ""), "ab");
    assert_eq!(found[0].1, [4, 5]);
}

#[test]
fn an_empty_query_lists_everything() {
    assert_eq!(filter(&mut picker(entries(), ""), "").len(), 4);
}

#[test]
fn recent_use_round_trips_through_its_file_and_keeps_the_newest() {
    let mut picker = picker(entries(), "");
    let mut remember = |value: &str, at| {
        picker
            .step(Message::Remember {
                value: value.into(),
                at,
            })
            .unwrap()
    };
    remember("terminal", 20);
    remember("site", 10);
    let recent = parse_recent("20\tterminal\n10\tsite");
    let text = format_recent(&recent, 1);
    assert_eq!(text, "20\tterminal");
    let parsed = parse_recent(&format!("{text}\nbroken\nx\ty"));
    assert_eq!(parsed.len(), 1);
    assert_eq!((parsed[0].value.as_str(), parsed[0].at), ("terminal", 20));
}
