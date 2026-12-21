use crate::Used;

const SAFE: i64 = (1 << 53) - 1;

pub fn parse_recent(text: &str) -> Vec<Used> {
    let mut recent: Vec<Used> = Vec::new();
    for line in text.split('\n') {
        let Some((at, value)) = line.split_once('\t').filter(|(at, _)| !at.is_empty()) else {
            continue;
        };
        let Some(at) = at.parse::<i64>().ok().filter(|at| at.abs() <= SAFE) else {
            continue;
        };
        match recent.iter_mut().find(|used| used.value == value) {
            Some(used) => used.at = at,
            None => recent.push(Used {
                value: value.into(),
                at,
            }),
        }
    }
    recent
}

pub fn format_recent(recent: &[Used], limit: usize) -> String {
    let mut sorted = recent.to_vec();
    sorted.sort_by_key(|used| std::cmp::Reverse(used.at));
    sorted
        .iter()
        .take(limit)
        .map(|used| format!("{}\t{}", used.at, used.value))
        .collect::<Vec<_>>()
        .join("\n")
}
