use crate::screen::Grid;
use crate::terminal::{key, runs, visible};
use crate::{Config, Effect, Message, Run, Terminal, TtyMode};
use topsi_core::Package;

fn text(grid: &Grid) -> String {
    grid.lines
        .iter()
        .map(|line| {
            line.iter()
                .map(|cell| cell.char.as_str())
                .collect::<String>()
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn run(text: &str, style: &str) -> Run {
    Run {
        text: text.into(),
        style: style.into(),
    }
}

#[test]
fn screen_keeps_known_styles_and_drops_unknown_escape_codes() {
    let mut grid = Grid::new(20, 5);
    grid.write("a\u{1b}[1;31mb\u{1b}[0mc\u{1b}]0;title\u{7}\u{1b}[?25ld\n");
    assert_eq!(text(&grid), "abc0;titled\n");
    assert_eq!(
        runs(&grid.lines[0])[..3],
        [run("a", ""), run("b", "bold fg-31"), run("c0;titled", "")]
    );
}

#[test]
fn screen_handles_return_erase_cursor_moves_wrap_and_clear() {
    let mut grid = Grid::new(4, 3);
    grid.write("abcdef");
    assert_eq!(text(&grid), "abcd\nef");
    grid.write("\rX\u{1b}[K");
    assert_eq!(text(&grid), "abcd\nX");
    grid.write("\u{1b}[2D\u{1b}[1CY");
    assert_eq!(text(&grid), "abcd\nXY");
    grid.write("\u{1b}[2J\u{1b}[Hok");
    assert_eq!(text(&grid), "ok\n");
}

#[test]
fn escape_sequences_split_across_writes_are_joined() {
    let mut grid = Grid::new(80, 24);
    grid.write("a\u{1b}[");
    grid.write("1mb");
    assert_eq!(runs(&grid.lines[0]).last().unwrap().style, "bold");
}

#[test]
fn scrollback_keeps_the_last_5000_lines_and_reports_dropped_lines() {
    let mut terminal = Terminal::new(Config {
        kind: TtyMode::Terminal,
        columns: Some(80),
        rows: Some(24),
    })
    .unwrap();
    terminal.step(Message::Draw).unwrap();
    terminal
        .step(Message::Write {
            text: "x\n".repeat(6000),
        })
        .unwrap();
    let Effect::Frame(frame) = terminal.step(Message::Draw).unwrap().remove(0) else {
        panic!("frame")
    };
    assert!((5000..=5100).contains(&frame.total), "{}", frame.total);
    assert!(frame.dropped > 0);
}

#[test]
fn the_cursor_line_is_split_around_the_cursor() {
    let mut terminal = Terminal::new(Config {
        kind: TtyMode::Terminal,
        columns: Some(80),
        rows: Some(24),
    })
    .unwrap();
    terminal
        .step(Message::Write {
            text: "ab\rx".into(),
        })
        .unwrap();
    let Effect::Frame(frame) = terminal.step(Message::Draw).unwrap().remove(0) else {
        panic!("frame")
    };
    let line = &frame.lines[0];
    assert_eq!(
        (line.before.clone(), line.cursor.as_deref()),
        (vec![run("x", "")], Some("b"))
    );
}

#[test]
fn transcript_keeps_recent_terminals_and_replays_complete_lines() {
    let mut transcript = Terminal::new(Config {
        kind: TtyMode::Transcript,
        columns: None,
        rows: None,
    })
    .unwrap();

    for key in 0..21 {
        transcript
            .step(Message::Record {
                key: key.to_string(),
                text: format!("line {key}\npartial"),
            })
            .unwrap();
    }

    let replayed = transcript
        .step(Message::Replay { key: "20".into() })
        .unwrap();
    assert!(matches!(
        replayed.as_slice(),
        [Effect::Replayed { text }] if text == "line 20\n"
    ));

    let evicted = transcript
        .step(Message::Replay { key: "0".into() })
        .unwrap();
    assert!(matches!(
        evicted.as_slice(),
        [Effect::Replayed { text }] if text.is_empty()
    ));
    assert_eq!(
        transcript
            .save()
            .transcript
            .map(|state| state.entries.len()),
        Some(20)
    );
}

#[test]
fn transcript_limit_counts_unicode_scalars_and_restores() {
    let mut transcript = Terminal::new(Config {
        kind: TtyMode::Transcript,
        columns: None,
        rows: None,
    })
    .unwrap();
    let value = "🙂".repeat(200_001);

    transcript
        .step(Message::Record {
            key: "terminal".into(),
            text: value,
        })
        .unwrap();

    let state = transcript.save();
    let restored = Terminal::restore(state).unwrap();

    assert_eq!(
        restored
            .save()
            .transcript
            .map(|state| state.entries[0].1.chars().count()),
        Some(200_000)
    );
}

fn input(effect: Option<Effect>) -> Option<String> {
    match effect {
        Some(Effect::Input { data }) => Some(data),
        _ => None,
    }
}

#[test]
fn keys_map_to_terminal_sequences_and_ctrl_c_copies_a_selection() {
    assert_eq!(
        input(key("ArrowUp", false, false, false, false)).as_deref(),
        Some("\u{1b}[A")
    );
    assert!(matches!(
        key("c", true, false, false, false),
        Some(Effect::Interrupt)
    ));
    assert!(key("c", true, false, false, true).is_none());
    assert_eq!(
        input(key("l", true, false, false, false)).as_deref(),
        Some("\u{c}")
    );
    assert!(key("Shift", false, false, false, false).is_none());
    assert!(key("1", false, true, false, false).is_none());
}

#[test]
fn announcements_drop_escape_sequences() {
    assert_eq!(visible("a\u{1b}[1mb\u{7}\n"), "ab\n");
}
