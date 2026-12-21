use crate::screen::Grid;
use crate::{Cell, Config, Effect, Frame, Line, Message, Run, State};
use topsi_core::Package;
use topsi_core::terminal::{
    DOWN, END, ESCAPE, FORWARD_DELETE, HOME, LEFT, RIGHT, RUBOUT, UP, control_key,
};

pub struct Terminal(State);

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
            Some(letter) if letter.is_ascii_lowercase() && letter != 'v' => Some(Effect::Input {
                data: control_key(letter).into(),
            }),
            _ => None,
        };
    }
    let data = named(key).or_else(|| single.map(String::from))?;
    Some(Effect::Input { data })
}

impl Terminal {
    fn line(&self, index: usize, cursor: Option<usize>) -> Line {
        let cells = self.0.grid.lines.get(index).map_or(&[][..], Vec::as_slice);
        let Some(column) = cursor else {
            return Line {
                index,
                before: runs(cells),
                cursor: None,
                after: vec![],
            };
        };
        Line {
            index,
            before: runs(&cells[..column.min(cells.len())]),
            cursor: Some(
                cells
                    .get(column)
                    .map_or(" ".into(), |cell| cell.char.clone()),
            ),
            after: runs(cells.get(column + 1..).unwrap_or_default()),
        }
    }

    fn draw(&mut self) -> Frame {
        let grid = &mut self.0.grid;
        let dropped = std::mem::take(&mut grid.dropped);
        let mut changed = std::mem::take(&mut grid.changed);
        let total = grid.lines.len();
        changed.extend(self.0.drawn.saturating_sub(dropped)..total);
        changed.insert(grid.row);
        if let Some(previous) = self.0.cursor_row.and_then(|row| row.checked_sub(dropped)) {
            changed.insert(previous);
        }
        let (row, column) = (grid.row, grid.column);
        let lines = changed
            .into_iter()
            .filter(|&index| index < total)
            .map(|index| self.line(index, (index == row).then_some(column)))
            .collect();
        self.0.cursor_row = Some(row);
        self.0.drawn = total;
        Frame {
            dropped,
            total,
            lines,
        }
    }
}

impl Package for Terminal {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = State;
    type Error = &'static str;

    fn new(config: Config) -> Result<Self, Self::Error> {
        Self::restore(State {
            grid: Grid::new(config.columns.max(1), config.rows.max(1)),
            drawn: 0,
            cursor_row: None,
        })
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        Ok(match message {
            Message::Write { text } => {
                self.0.grid.write(&text);
                vec![Effect::Changed {
                    visible: visible(&text),
                }]
            }
            Message::Resize { columns, rows } => {
                self.0.grid.resize(columns, rows);
                vec![]
            }
            Message::Draw => vec![Effect::Frame(self.draw())],
            Message::Key {
                key: name,
                ctrl,
                alt,
                meta,
                selection,
            } => key(&name, ctrl, alt, meta, selection).into_iter().collect(),
            Message::Paste { text } => vec![Effect::Input {
                data: text.replace("\r\n", "\r").replace('\n', "\r"),
            }],
        })
    }

    fn save(&self) -> State {
        State {
            grid: self.0.grid.clone(),
            drawn: self.0.drawn,
            cursor_row: self.0.cursor_row,
        }
    }

    fn restore(state: State) -> Result<Self, Self::Error> {
        Ok(Self(state))
    }
}
