use os_journal::{Entry, RETENTION, append, entries};

fn entry(tick: u64) -> Entry {
    Entry {
        origin: "controller".into(),
        tick,
        category: "boot".into(),
        detail: format!("{tick}"),
    }
}

#[test]
fn s10_a_full_log_drops_its_oldest_entry() {
    for tick in 0..=RETENTION as u64 {
        append(entry(tick));
    }
    let kept = entries();
    assert_eq!(kept.len(), RETENTION);
    assert_eq!(kept.first().map(|found| found.tick), Some(1));
    assert_eq!(kept.last().map(|found| found.tick), Some(RETENTION as u64));
}
