wit_bindgen::generate!({
    path: ["../../../../os/share/interfaces/core@1.wit", "../../../../os/share/interfaces/app@1.wit"],
    world: "topsi:app/application",
    generate_all,
});

use exports::topsi::app::app::{Effect, Guest, GuestInstance, Instance, Message};
use std::cell::RefCell;

struct Screen {
    view: RefCell<View>,
}

struct View {
    columns: u32,
    rows: u32,
    key: String,
}

impl Guest for Screen {
    type Instance = Screen;
}

impl View {
    fn draw(&self) -> Effect {
        let width = usize::try_from(self.columns.max(24)).unwrap_or(24);
        let edge = format!("+{}+\r\n", "-".repeat(width - 2));
        let lines = [
            format!("| screen {}x{}", self.columns, self.rows),
            format!("| key: {}", self.key),
            "| q quits".to_string(),
        ];
        let body: String = lines
            .iter()
            .map(|line| format!("{line:<inner$}|\r\n", inner = width - 1))
            .collect();
        Effect::Write(format!("\x1b[2J\x1b[H{edge}{body}{edge}"))
    }
}

impl GuestInstance for Screen {
    fn create() -> Result<Instance, String> {
        let view = View {
            columns: 40,
            rows: 10,
            key: String::new(),
        };
        Ok(Instance::new(Screen {
            view: RefCell::new(view),
        }))
    }

    fn restore(_: Vec<u8>) -> Result<Instance, String> {
        Self::create()
    }

    fn step(&self, message: Message) -> Result<Vec<Effect>, String> {
        let mut view = self.view.borrow_mut();
        match message {
            Message::Stdin(data) if data == "q" => return Ok(vec![Effect::Exit(0)]),
            Message::Stop => return Ok(vec![Effect::Exit(130)]),
            Message::Result(_) => return Ok(Vec::new()),
            Message::Stdin(data) => view.key = data.replace('\x1b', "^["),
            Message::Resize(size) => (view.columns, view.rows) = (size.columns, size.rows),
            Message::Init(_) => {}
        }
        Ok(vec![view.draw()])
    }

    fn save(&self) -> Vec<u8> {
        Vec::new()
    }
}

export!(Screen);
