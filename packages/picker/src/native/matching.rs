use crate::{Entry, Match, Used};

fn lower(text: &str) -> Vec<char> {
    text.chars()
        .map(|char| char.to_lowercase().next().unwrap_or(char))
        .collect()
}

fn letters(query: &str) -> Vec<char> {
    lower(query)
        .into_iter()
        .filter(|char| *char != ' ')
        .collect()
}

pub fn match_positions(label: &str, query: &str) -> Option<Vec<usize>> {
    let haystack = lower(label);
    let mut positions = Vec::new();
    let mut from = 0;
    for char in letters(query) {
        let index = from
            + haystack
                .get(from..)?
                .iter()
                .position(|item| *item == char)?;
        positions.push(index);
        from = index + 1;
    }
    Some(positions)
}

fn tighten(label: &str, query: &str, positions: &[usize]) -> Vec<usize> {
    let Some(&last) = positions.last() else {
        return vec![];
    };
    let text = lower(label);
    let mut tight = Vec::new();
    let mut to = last + 1;
    for char in letters(query).into_iter().rev() {
        let index = text[..to]
            .iter()
            .rposition(|item| *item == char)
            .unwrap_or(0);
        tight.insert(0, index);
        to = index;
    }
    tight
}

struct Scored {
    found: Match,
    spread: f64,
    used: i64,
}

fn score(entry: &Entry, query: &str, recent: &[Used]) -> Option<Scored> {
    let loose = match_positions(&entry.label, query)?;
    let positions = tighten(&entry.label, query, &loose);
    let spread = match (positions.first(), positions.last()) {
        (Some(&first), Some(&last)) => {
            (last - first) as f64 - positions.len() as f64 + 1.0 + first as f64 / 100.0
        }
        _ => 0.0,
    };
    let offsets: Vec<usize> = entry
        .label
        .chars()
        .scan(0, |offset, char| {
            let start = *offset;
            *offset += char.len_utf16();
            Some(start)
        })
        .collect();
    let positions = positions.iter().map(|&index| offsets[index]).collect();
    let used = recent
        .iter()
        .find(|used| used.value == entry.value)
        .map_or(0, |used| used.at);
    Some(Scored {
        found: Match {
            entry: entry.clone(),
            positions,
        },
        spread,
        used,
    })
}

pub fn filter(entries: &[Entry], recent: &[Used], query: &str, limit: usize) -> Vec<Match> {
    let mut scored: Vec<Scored> = entries
        .iter()
        .filter_map(|entry| score(entry, query, recent))
        .collect();
    scored.sort_by(|left, right| {
        let (a, b) = (&left.found.entry.label, &right.found.entry.label);
        left.spread
            .total_cmp(&right.spread)
            .then(right.used.cmp(&left.used))
            .then(a.chars().count().cmp(&b.chars().count()))
            .then(a.cmp(b))
    });
    scored
        .into_iter()
        .take(limit)
        .map(|item| item.found)
        .collect()
}
