wit_bindgen::generate!({
    path: "app@1.wit",
    world: "topsi:app/application",
    generate_all,
});

use exports::topsi::app::app::{
    Answer, Effect, FileOp, FileRequest, Guest, GuestInstance, Instance, Message, Outcome, Value,
};
use std::cell::RefCell;

const FOLDER: &str = "/home/visitor/.local/state/notes";
const FILE: &str = "/home/visitor/.local/state/notes/notes.txt";
const MADE: u32 = 1;
const READ: u32 = 2;
const WRITTEN: u32 = 3;

#[derive(Clone, Copy, PartialEq)]
enum Mode {
    Live,
    Add,
    List,
    Serve(u32),
}

struct Book {
    mode: Mode,
    draft: String,
    notes: Vec<String>,
}

struct Notes {
    book: RefCell<Book>,
}

impl Guest for Notes {
    type Instance = Notes;
}

fn fs(id: u32, op: FileOp, path: &str, text: Option<String>) -> Effect {
    Effect::Fs(FileRequest {
        id,
        op,
        path: path.into(),
        value: text.map(String::into_bytes),
    })
}

fn reply(id: u32, notes: &[String]) -> Effect {
    let latest = serde_json::to_string(&notes.last()).unwrap_or_default();
    Effect::Reply(Answer {
        id,
        outcome: Outcome::Value(Value::Json(latest)),
    })
}

fn listed(notes: &[String]) -> String {
    notes.iter().map(|note| format!("- {note}\r\n")).collect()
}

impl Book {
    fn render(&self) -> Effect {
        Effect::Write(format!(
            "\x1b[2J\x1b[HNotes\r\n{}> {}",
            listed(&self.notes),
            self.draft
        ))
    }

    fn store(&self) -> Effect {
        let text = self.notes.iter().map(|note| format!("{note}\n")).collect();
        fs(WRITTEN, FileOp::Write, FILE, Some(text))
    }

    fn start(&mut self, args: &[String]) -> Vec<Effect> {
        match args.split_first() {
            Some((first, rest)) if first == "add" => {
                (self.mode, self.draft) = (Mode::Add, rest.join(" "))
            }
            Some((first, _)) if first == "list" => self.mode = Mode::List,
            _ => {}
        }
        vec![
            fs(MADE, FileOp::Mkdir, FOLDER, None),
            fs(READ, FileOp::Read, FILE, None),
        ]
    }

    fn answered(&mut self, Answer { id, outcome }: Answer) -> Vec<Effect> {
        match (id, &self.mode) {
            (READ, _) => {
                let found = match outcome {
                    Outcome::Value(Value::Bytes(bytes)) => {
                        String::from_utf8_lossy(&bytes).into_owned()
                    }
                    _ => String::new(),
                };
                self.notes = found
                    .split('\n')
                    .filter(|line| !line.is_empty())
                    .map(Into::into)
                    .collect();
                match self.mode {
                    Mode::List => vec![Effect::Write(listed(&self.notes)), Effect::Exit(0)],
                    Mode::Add => {
                        self.notes.push(self.draft.clone());
                        vec![self.store()]
                    }
                    Mode::Live => vec![self.render()],
                    Mode::Serve(id) => vec![reply(id, &self.notes)],
                }
            }
            (WRITTEN, Mode::Add) => vec![
                Effect::Write(format!("added: {}\r\n", self.draft)),
                Effect::Exit(0),
            ],
            _ => Vec::new(),
        }
    }

    fn typed(&mut self, data: &str) -> Vec<Effect> {
        let mut effects = Vec::new();
        for character in data.chars() {
            if character == '\x1b' {
                return vec![Effect::Exit(0)];
            }
            if character == '\r' && !self.draft.is_empty() {
                self.notes.push(std::mem::take(&mut self.draft));
                effects.push(self.store());
            } else if character == '\x7f' {
                self.draft.pop();
            } else if character >= ' ' {
                self.draft.push(character);
            }
        }
        effects.push(self.render());
        effects
    }
}

impl GuestInstance for Notes {
    fn create() -> Result<Instance, String> {
        let book = Book {
            mode: Mode::Live,
            draft: String::new(),
            notes: Vec::new(),
        };
        Ok(Instance::new(Notes {
            book: RefCell::new(book),
        }))
    }

    fn restore(state: Vec<u8>) -> Result<Instance, String> {
        let text = String::from_utf8_lossy(&state).into_owned();
        let mut lines = text.split('\n');
        let draft = lines.next().unwrap_or_default().to_string();
        let notes = lines
            .filter(|line| !line.is_empty())
            .map(Into::into)
            .collect();
        let book = Book {
            mode: Mode::Live,
            draft,
            notes,
        };
        Ok(Instance::new(Notes {
            book: RefCell::new(book),
        }))
    }

    fn step(&self, message: Message) -> Result<Vec<Effect>, String> {
        let mut book = self.book.borrow_mut();
        Ok(match message {
            Message::Init(init) => book.start(&init.args),
            Message::Result(answer) => book.answered(answer),
            Message::Stdin(data) => book.typed(&data),
            Message::Stop => vec![Effect::Exit(130)],
            Message::Resize(_) if book.mode == Mode::Live => vec![book.render()],
            Message::Serve(call) if call.method == "latest" => {
                book.mode = Mode::Serve(call.id);
                vec![fs(READ, FileOp::Read, FILE, None)]
            }
            Message::Serve(call) => vec![Effect::Reply(Answer {
                id: call.id,
                outcome: Outcome::Error("NOT_FOUND".into()),
            })],
            _ => Vec::new(),
        })
    }

    fn save(&self) -> Vec<u8> {
        let book = self.book.borrow();
        [book.draft.clone()]
            .iter()
            .chain(&book.notes)
            .cloned()
            .collect::<Vec<_>>()
            .join("\n")
            .into_bytes()
    }
}

export!(Notes);
