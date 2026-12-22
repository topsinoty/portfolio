use crate::Cell;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use topsi_core::terminal::{ESCAPE, RUBOUT};
use tsify::Tsify;

const SCROLLBACK: usize = 5000;
const TRIM: usize = 100;

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct Grid {
    pub lines: Vec<Vec<Cell>>,
    pub columns: usize,
    pub rows: usize,
    pub row: usize,
    pub column: usize,
    #[tsify(type = "string[]")]
    pub style: BTreeSet<String>,
    pub style_key: String,
    pub dropped: usize,
    #[tsify(type = "number[]")]
    pub changed: BTreeSet<usize>,
    pub pending: String,
}

fn attribute(code: u32) -> Option<&'static str> {
    Some(match code {
        1 => "bold",
        2 => "dim",
        3 => "italic",
        4 => "underline",
        7 => "inverse",
        _ => return None,
    })
}

fn resets(code: u32) -> &'static [&'static str] {
    match code {
        22 => &["bold", "dim"],
        23 => &["italic"],
        24 => &["underline"],
        27 => &["inverse"],
        39 => &["fg-"],
        49 => &["bg-"],
        _ => &[],
    }
}

fn color(code: u32) -> Option<String> {
    let within = |low: u32| (low..=low + 7).contains(&code);
    if within(30) || within(90) {
        Some(format!("fg-{code}"))
    } else if within(40) || within(100) {
        Some(format!("bg-{code}"))
    } else {
        None
    }
}

fn remove(style: &mut BTreeSet<String>, names: &[&str]) {
    style.retain(|item| {
        !names.iter().any(|name| {
            if name.ends_with('-') {
                item.starts_with(name)
            } else {
                item == name
            }
        })
    });
}

impl Grid {
    pub fn new(columns: usize, rows: usize) -> Self {
        Self {
            lines: vec![vec![]],
            columns,
            rows,
            row: 0,
            column: 0,
            style: BTreeSet::new(),
            style_key: String::new(),
            dropped: 0,
            changed: BTreeSet::from([0]),
            pending: String::new(),
        }
    }

    fn top(&self) -> usize {
        self.lines.len().saturating_sub(self.rows)
    }

    fn shift(&mut self) {
        let excess = self.lines.len().saturating_sub(SCROLLBACK);
        if excess <= TRIM {
            return;
        }
        self.lines.drain(..excess);
        self.dropped += excess;
        self.row = self.row.saturating_sub(excess);
        self.changed = self
            .changed
            .iter()
            .filter_map(|item| item.checked_sub(excess))
            .collect();
    }

    fn ensure(&mut self, index: usize) {
        while self.lines.len() <= index {
            self.lines.push(vec![]);
            self.changed.insert(self.lines.len() - 1);
        }
        self.shift();
    }

    fn newline(&mut self) {
        self.row += 1;
        self.column = 0;
        let row = self.row;
        self.ensure(row);
    }

    fn put(&mut self, char: char) {
        if self.column >= self.columns {
            self.newline();
        }
        let cell = Cell {
            char: char.to_string(),
            style: self.style_key.clone(),
        };
        let column = self.column;
        if let Some(line) = self.lines.get_mut(self.row) {
            while line.len() < column {
                line.push(Cell {
                    char: " ".into(),
                    style: String::new(),
                });
            }
            match line.get_mut(column) {
                Some(slot) => *slot = cell,
                None => line.push(cell),
            }
        }
        self.column += 1;
        self.changed.insert(self.row);
    }

    fn erase_line(&mut self, mode: u32) {
        let column = self.column;
        if let Some(line) = self.lines.get_mut(self.row) {
            if mode == 2 {
                line.clear();
            } else {
                line.truncate(column);
            }
        }
        self.changed.insert(self.row);
    }

    fn clear(&mut self) {
        let top = self.top();
        for (index, line) in self.lines.iter_mut().enumerate().skip(top) {
            line.clear();
            self.changed.insert(index);
        }
        self.row = top;
        self.column = 0;
    }

    fn set_style(&mut self, codes: &[u32]) {
        for &code in if codes.is_empty() { &[0][..] } else { codes } {
            if code == 0 {
                self.style.clear();
            } else if let Some(name) = attribute(code) {
                self.style.insert(name.into());
            } else if let Some(color) = color(code) {
                remove(&mut self.style, &[&color[..3]]);
                self.style.insert(color);
            } else {
                remove(&mut self.style, resets(code));
            }
        }
        self.style_key = self.style.iter().cloned().collect::<Vec<_>>().join(" ");
    }

    fn act(&mut self, action: char, values: &[u32]) {
        let first = values.first().copied().unwrap_or(0);
        let count = first.max(1) as usize;
        match action {
            'A' => self.row = self.row.saturating_sub(count).max(self.top()),
            'B' => {
                self.row += count;
                let row = self.row;
                self.ensure(row);
            }
            'C' => self.column = (self.column + count).min(self.columns.saturating_sub(1)),
            'D' => self.column = self.column.saturating_sub(count),
            'H' => {
                self.row = self.top() + first.saturating_sub(1) as usize;
                self.column = values.get(1).copied().unwrap_or(0).saturating_sub(1) as usize;
                let row = self.row;
                self.ensure(row);
            }
            'K' => self.erase_line(first),
            'J' if first == 2 => self.clear(),
            'm' => self.set_style(values),
            _ => {}
        }
    }

    fn sequence(&mut self, text: &[char], start: usize) -> Option<usize> {
        if text.get(start + 1) != Some(&'[') {
            return Some(start + 2);
        }
        let body = text.get(start + 2..)?;
        let length = body.iter().position(|char| ('@'..='~').contains(char))?;
        let (head, tail) = body.split_at_checked(length)?;
        let (&last, _) = tail.split_first()?;
        let parameters: String = head.iter().collect();
        if parameters
            .split(';')
            .all(|part| part.chars().all(|c| c.is_ascii_digit()))
        {
            let values: Vec<u32> = if parameters.is_empty() {
                vec![]
            } else {
                parameters
                    .split(';')
                    .map(|part| part.parse().unwrap_or(0))
                    .collect()
            };
            self.act(last, &values);
        }
        Some(start + 2 + length + 1)
    }

    fn control(&mut self, char: char) {
        match char {
            '\n' => self.newline(),
            '\r' => self.column = 0,
            '\u{8}' => self.column = self.column.saturating_sub(1),
            '\t' => {
                let stop = ((self.column / 8 + 1) * 8).min(self.columns);
                while self.column < stop {
                    self.put(' ');
                }
            }
            _ => {}
        }
    }

    pub fn write(&mut self, input: &str) {
        let text: Vec<char> = std::mem::take(&mut self.pending)
            .chars()
            .chain(input.chars())
            .collect();
        let mut index = 0;
        while let Some(&char) = text.get(index) {
            if char == ESCAPE {
                let next = if index + 1 < text.len() {
                    self.sequence(&text, index)
                } else {
                    None
                };
                match next {
                    Some(next) => index = next,
                    None => {
                        self.pending = text.iter().skip(index).collect();
                        return;
                    }
                }
            } else {
                if char == RUBOUT || char < ' ' {
                    self.control(char);
                } else {
                    self.put(char);
                }
                index += 1;
            }
        }
    }

    pub fn resize(&mut self, columns: usize, rows: usize) {
        self.columns = columns.max(1);
        self.rows = rows.max(1);
    }
}
