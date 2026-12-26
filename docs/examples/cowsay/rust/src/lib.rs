wit_bindgen::generate!({
    path: "app@1.wit",
    world: "topsi:app/application",
    generate_all,
});

use exports::topsi::app::app::{
    Answer, Effect, Guest, GuestInstance, Instance, Message, Outcome, ServiceCall, Value,
};

struct Cowsay;

impl Guest for Cowsay {
    type Instance = Cowsay;
}

fn cow(text: &str) -> String {
    let width = text.chars().count() + 2;
    let lines = [
        format!(" {}", "_".repeat(width)),
        format!("< {text} >"),
        format!(" {}", "-".repeat(width)),
        r"        \   ^__^".into(),
        r"         \  (oo)\_______".into(),
        r"            (__)\       )\/\".into(),
        "                ||----w |".into(),
        "                ||     ||".into(),
    ];
    lines.map(|line| format!("{line}\r\n")).concat()
}

fn latest(outcome: Outcome) -> String {
    let found = match outcome {
        Outcome::Value(Value::Json(text)) => serde_json::from_str::<Option<String>>(&text).ok(),
        _ => None,
    };
    found.flatten().unwrap_or_else(|| "moo".into())
}

impl GuestInstance for Cowsay {
    fn create() -> Result<Instance, String> {
        Ok(Instance::new(Cowsay))
    }

    fn restore(_: Vec<u8>) -> Result<Instance, String> {
        Self::create()
    }

    fn step(&self, message: Message) -> Result<Vec<Effect>, String> {
        Ok(match message {
            Message::Init(init) if init.args.is_empty() => vec![Effect::Call(ServiceCall {
                id: 1,
                interface: "notes@1".into(),
                method: "latest".into(),
                args: "{}".into(),
            })],
            Message::Init(init) => vec![Effect::Write(cow(&init.args.join(" "))), Effect::Exit(0)],
            Message::Result(Answer { id: 1, outcome }) => {
                vec![Effect::Write(cow(&latest(outcome))), Effect::Exit(0)]
            }
            Message::Stop => vec![Effect::Exit(130)],
            _ => Vec::new(),
        })
    }

    fn save(&self) -> Vec<u8> {
        Vec::new()
    }
}

export!(Cowsay);
