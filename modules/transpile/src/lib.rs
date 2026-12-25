pub mod module;

wit_bindgen::generate!({
    path: ["../../os/share/interfaces/core@1.wit", "../../os/share/interfaces/transpile@1.wit"],
    world: "topsi:transpile/transpiler",
    generate_all,
});

use exports::topsi::transpile::transpile as wit;
use topsi_core::Package;

pub struct Transpile;

impl Package for Transpile {
    type Config = ();
    type Message = wit::Message;
    type Effect = wit::Effect;
    type State = ();
    type Error = String;

    fn new((): ()) -> Result<Self, String> {
        Ok(Self)
    }

    fn step(&mut self, message: wit::Message) -> Result<Vec<wit::Effect>, String> {
        let wit::Message::Transpile(component) = message;
        Ok(vec![
            module::module(&component).map_or_else(wit::Effect::Failed, wit::Effect::Transpiled),
        ])
    }

    fn save(&self) {}

    fn restore((): ()) -> Result<Self, String> {
        Ok(Self)
    }
}

topsi_core::component!(Transpile, wit, without config or state);
