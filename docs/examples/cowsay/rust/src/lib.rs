wit_bindgen::generate!({
    path: ["../../../../os/share/interfaces/core@1.wit", "../../../../os/share/interfaces/app@1.wit"],
    world: "topsi:app/application",
    generate_all,
});

use exports::topsi::app::app::{Effect, Guest, GuestInstance, Instance, Message};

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

impl GuestInstance for Cowsay {
    fn create() -> Result<Instance, String> {
        Ok(Instance::new(Cowsay))
    }

    fn restore(_: Vec<u8>) -> Result<Instance, String> {
        Self::create()
    }

    fn step(&self, message: Message) -> Result<Vec<Effect>, String> {
        Ok(match message {
            Message::Init(init) if init.args.is_empty() => {
                vec![Effect::Write(cow("moo")), Effect::Exit(0)]
            }
            Message::Init(init) => vec![Effect::Write(cow(&init.args.join(" "))), Effect::Exit(0)],
            Message::Stop => vec![Effect::Exit(130)],
            Message::Stdin(_) | Message::Resize(_) | Message::Result(_) => Vec::new(),
        })
    }

    fn save(&self) -> Vec<u8> {
        Vec::new()
    }
}

export!(Cowsay);
