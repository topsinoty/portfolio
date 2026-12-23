wit_bindgen::generate!({
    path: ["../../../os/share/interfaces/core@1.wit", "../../../os/share/interfaces/app@1.wit"],
    world: "topsi:app/application",
    generate_all,
});

use exports::topsi::app::app::{
    Answer, Effect, FileOp, FileRequest, Guest, GuestInstance, Init, Instance, Message, Outcome,
    Value,
};

const READ: u32 = 2;
const NOTE: u32 = 1;

struct Hello;

impl Guest for Hello {
    type Instance = Hello;
}

fn write(text: &str) -> Effect {
    Effect::Write(format!("{text}\r\n"))
}

fn fs(id: u32, op: FileOp, path: &str, value: Option<&str>) -> Effect {
    Effect::Fs(FileRequest {
        id,
        op,
        path: path.into(),
        value: value.map(|text| text.as_bytes().to_vec()),
    })
}

fn start(Init { args, .. }: Init) -> Vec<Effect> {
    match args.as_slice() {
        [mode, path] if mode == "read" => vec![fs(READ, FileOp::Read, path, None)],
        [mode, ..] if mode == "save" => vec![
            write(&format!("hello {}", args.join(" "))),
            fs(0, FileOp::Mkdir, "/home/visitor/notes", None),
            fs(
                NOTE,
                FileOp::Write,
                "/home/visitor/notes/hello.txt",
                Some("kept"),
            ),
        ],
        _ => vec![write(&format!("hello {}", args.join(" ")))],
    }
}

fn answered(Answer { id, outcome }: Answer) -> Vec<Effect> {
    let text = match outcome {
        Outcome::Error(error) => error,
        Outcome::Value(Value::Bytes(bytes)) => String::from_utf8_lossy(&bytes).into_owned(),
        Outcome::Value(_) => "saved".into(),
    };
    match id {
        READ => vec![write(&text), Effect::Exit(0)],
        NOTE => vec![write(&text)],
        _ => Vec::new(),
    }
}

impl GuestInstance for Hello {
    fn create() -> Result<Instance, String> {
        Ok(Instance::new(Hello))
    }

    fn restore(_: Vec<u8>) -> Result<Instance, String> {
        Self::create()
    }

    fn step(&self, message: Message) -> Result<Vec<Effect>, String> {
        Ok(match message {
            Message::Init(init) => start(init),
            Message::Result(answer) => answered(answer),
            Message::Stdin(data) if data.contains('q') => vec![write("bye"), Effect::Exit(0)],
            Message::Stop => vec![Effect::Exit(0)],
            Message::Stdin(_) | Message::Resize(_) => Vec::new(),
        })
    }

    fn save(&self) -> Vec<u8> {
        Vec::new()
    }
}

export!(Hello);
