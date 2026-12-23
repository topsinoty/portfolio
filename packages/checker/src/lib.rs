mod compare;
pub mod component;

wit_bindgen::generate!({
    path: "../../os/share/interfaces/check@1.wit",
    world: "checker",
});

use exports::topsi::check::check::{Effect, Guest, GuestInstance, Instance, Message, Request};

struct Checker;

impl Guest for Checker {
    type Instance = Checker;
}

fn run(request: Request) -> Result<(), String> {
    let want = component::interfaces(&request.interfaces)?;
    component::check(&request.bytes, &want, &request.provides, &request.granted)
}

impl GuestInstance for Checker {
    fn create() -> Result<Instance, String> {
        Ok(Instance::new(Checker))
    }

    fn restore() -> Result<Instance, String> {
        Self::create()
    }

    fn step(&self, message: Message) -> Result<Vec<Effect>, String> {
        let Message::Check(request) = message;
        Ok(vec![
            run(request).map_or_else(Effect::Refused, |()| Effect::Checked),
        ])
    }

    fn save(&self) {}
}

export!(Checker);
