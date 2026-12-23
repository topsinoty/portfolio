use crate::screen::Grid;
use crate::{
    Cell, Effect, Frame, Key, Line, Message, Run, SavedGrid, Size, TerminalState, count, size,
};
use topsi_core::terminal::{
    DOWN, END, ESCAPE, FORWARD_DELETE, HOME, LEFT, RIGHT, RUBOUT, UP, control_key,
};

pub struct Screen {
    grid: Grid,
    drawn: usize,
    cursor_row: Option<usize>,
}

pub fn runs(cells: &[Cell]) -> Vec<Run> {
    let mut result: Vec<Run> = Vec::new();
    for cell in cells {
        match result.last_mut() {
            Some(last) if last.style == cell.style => last.text.push_str(&cell.char),
            _ => result.push(Run {
                text: cell.char.clone(),
                style: cell.style.clone(),
            }),
        }
    }
    result
}

pub fn visible(text: &str) -> String {
    let mut result = String::new();
    let mut escape = false;
    for char in text.chars() {
        let start = char == ESCAPE;
        let last = ('@'..='~').contains(&char) && char != '[';
        if !escape && !start && (char == '\n' || char >= ' ') {
            result.push(char);
        }
        escape = start || (escape && !last);
    }
    result
}

fn named(key: &str) -> Option<String> {
    Some(match key {
        "Enter" => "\r".into(),
        "Backspace" => RUBOUT.into(),
        "Tab" => "\t".into(),
        "Escape" => ESCAPE.into(),
        "ArrowUp" => UP.into(),
        "ArrowDown" => DOWN.into(),
        "ArrowRight" => RIGHT.into(),
        "ArrowLeft" => LEFT.into(),
        "Home" => HOME.into(),
        "End" => END.into(),
        "Delete" => FORWARD_DELETE.into(),
        _ => return None,
    })
}

pub fn key(key: &str, ctrl: bool, alt: bool, meta: bool, selection: bool) -> Option<Effect> {
    if meta || alt {
        return None;
    }
    let mut chars = key.chars();
    let single = chars.next().filter(|_| chars.next().is_none());
    if ctrl {
        let letter = single.map(|c| c.to_ascii_lowercase());
        return match letter {
            Some('c') if selection => None,
            Some('c') => Some(Effect::Interrupt),
            Some(letter) if letter.is_ascii_lowercase() && letter != 'v' => {
                Some(Effect::Input(control_key(letter).into()))
            }
            _ => None,
        };
    }
    let data = named(key).or_else(|| single.map(String::from))?;
    Some(Effect::Input(data))
}

impl Screen {
    fn line(&self, index: usize, cursor: Option<usize>) -> Line {
        let cells = self.grid.lines.get(index).map_or(&[][..], Vec::as_slice);
        let Some(column) = cursor else {
            return Line {
                index: count(index),
                before: runs(cells),
                cursor: None,
                after: vec![],
            };
        };
        Line {
            index: count(index),
            before: runs(cells.get(..column).unwrap_or(cells)),
            cursor: Some(
                cells
                    .get(column)
                    .map_or(" ".into(), |cell| cell.char.clone()),
            ),
            after: runs(cells.get(column + 1..).unwrap_or_default()),
        }
    }

    fn draw(&mut self) -> Frame {
        let grid = &mut self.grid;
        let dropped = std::mem::take(&mut grid.dropped);
        let mut changed = std::mem::take(&mut grid.changed);
        let total = grid.lines.len();
        changed.extend(self.drawn.saturating_sub(dropped)..total);
        changed.insert(grid.row);
        if let Some(previous) = self.cursor_row.and_then(|row| row.checked_sub(dropped)) {
            changed.insert(previous);
        }
        let (row, column) = (grid.row, grid.column);
        let lines = changed
            .into_iter()
            .filter(|&index| index < total)
            .map(|index| self.line(index, (index == row).then_some(column)))
            .collect();
        self.cursor_row = Some(row);
        self.drawn = total;
        Frame {
            dropped: count(dropped),
            total: count(total),
            lines,
        }
    }

    pub fn new(columns: usize, rows: usize) -> Self {
        Self {
            grid: Grid::new(columns.max(1), rows.max(1)),
            drawn: 0,
            cursor_row: None,
        }
    }

    pub fn step(&mut self, message: Message) -> Result<Vec<Effect>, &'static str> {
        Ok(match message {
            Message::Write(text) => {
                self.grid.write(&text);
                vec![Effect::Changed(visible(&text))]
            }
            Message::Resize(Size { columns, rows }) => {
                self.grid.resize(size(columns), size(rows));
                vec![]
            }
            Message::Draw => vec![Effect::Frame(self.draw())],
            Message::Key(Key {
                key: name,
                ctrl,
                alt,
                meta,
                selection,
            }) => key(&name, ctrl, alt, meta, selection).into_iter().collect(),
            Message::Paste(text) => vec![Effect::Input(
                text.replace("\r\n", "\r").replace('\n', "\r"),
            )],
            Message::Record(_) | Message::Replay(_) => return Err("MESSAGE_MODE"),
        })
    }

    pub fn save(&self) -> TerminalState {
        let grid = &self.grid;
        TerminalState {
            grid: SavedGrid {
                lines: grid.lines.clone(),
                columns: count(grid.columns),
                rows: count(grid.rows),
                row: count(grid.row),
                column: count(grid.column),
                style: grid.style.iter().cloned().collect(),
                style_key: grid.style_key.clone(),
                dropped: count(grid.dropped),
                changed: grid.changed.iter().copied().map(count).collect(),
                pending: grid.pending.clone(),
            },
            drawn: count(self.drawn),
            cursor_row: self.cursor_row.map(count),
        }
    }

    pub fn restore(state: TerminalState) -> Self {
        let saved = state.grid;
        Self {
            grid: Grid {
                lines: saved.lines,
                columns: size(saved.columns),
                rows: size(saved.rows),
                row: size(saved.row),
                column: size(saved.column),
                style: saved.style.into_iter().collect(),
                style_key: saved.style_key,
                dropped: size(saved.dropped),
                changed: saved.changed.into_iter().map(size).collect(),
                pending: saved.pending,
            },
            drawn: size(state.drawn),
            cursor_row: state.cursor_row.map(size),
        }
    }
}
