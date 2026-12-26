wit_bindgen::generate!({
    path: "app@1.wit",
    world: "topsi:app/application",
    generate_all,
});

use exports::topsi::app::app::{
    Answer, Effect, Guest, GuestInstance, Input, Instance, Message, Outcome, ServiceCall, Value,
};
use serde_json::json;
use std::cell::RefCell;

const OPENED: u32 = 1;
const DRAWN: u32 = 2;

struct Screen {
    view: RefCell<View>,
}

struct View {
    surface: u32,
    columns: u32,
    rows: u32,
    key: String,
}

impl Guest for Screen {
    type Instance = Screen;
}

fn call(id: u32, method: &str, args: &serde_json::Value) -> Effect {
    Effect::Call(ServiceCall {
        id,
        interface: "display@1".into(),
        method: method.into(),
        args: args.to_string(),
    })
}

impl View {
    fn draw(&self) -> Vec<Effect> {
        let width = usize::try_from(self.columns.max(24)).unwrap_or(24);
        let edge = format!("+{}+", "-".repeat(width - 2));
        let body = [
            format!("| screen {}x{}", self.columns, self.rows),
            format!("| key: {}", self.key),
            "| q quits".to_string(),
        ]
        .map(|line| format!("{line:<inner$}|", inner = width - 1));
        let texts = [&[edge.clone()][..], &body[..], &[edge][..]].concat();
        let lines: Vec<_> = texts
            .iter()
            .enumerate()
            .map(|(index, text)| json!({"after": [], "before": [{"style": "", "text": text}], "index": index}))
            .collect();
        let frame = json!({"dropped": 0, "lines": lines, "total": lines.len()});
        vec![call(DRAWN, "draw", &json!({"frame": frame, "surface": self.surface}))]
    }

    fn input(&mut self, event: Input) -> Vec<Effect> {
        match event {
            Input::Key(pressed) if pressed.key.key == "q" => vec![Effect::Exit(0)],
            Input::Key(pressed) => {
                self.key = pressed.key.key;
                self.draw()
            }
            Input::Resize(resized) => {
                (self.columns, self.rows) = (resized.size.columns, resized.size.rows);
                self.draw()
            }
            Input::Close(_) => vec![Effect::Exit(0)],
            _ => Vec::new(),
        }
    }
}

impl GuestInstance for Screen {
    fn create() -> Result<Instance, String> {
        let view = View {
            surface: 0,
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
        Ok(match message {
            Message::Init(_) => vec![call(OPENED, "open", &json!({"title": "screen"}))],
            Message::Result(Answer {
                id: OPENED,
                outcome: Outcome::Value(Value::Json(text)),
            }) => {
                view.surface = serde_json::from_str(&text).unwrap_or_default();
                view.draw()
            }
            Message::Input(event) => view.input(event),
            Message::Stop => vec![Effect::Exit(130)],
            _ => Vec::new(),
        })
    }

    fn save(&self) -> Vec<u8> {
        Vec::new()
    }
}

export!(Screen);
