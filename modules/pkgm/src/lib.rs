mod archive;
mod boundary;
mod compare;
pub mod component;
pub mod definition;
mod installed;
mod linker;
mod lock;
pub mod metadata;
mod records;
mod resolver;
mod source;
mod validator;

wit_bindgen::generate!({
    path: ["../../os/share/interfaces/core@1.wit", "../../os/share/interfaces/pkgm@1.wit"],
    world: "topsi:pkgm/package-manager",
    generate_all,
});

use exports::topsi::pkgm::pkgm as wit;
use topsi_core::Package;

pub struct Pkgm;

impl Package for Pkgm {
    type Config = ();
    type Message = wit::Message;
    type Effect = wit::Effect;
    type State = ();
    type Error = String;

    fn new((): ()) -> Result<Self, String> {
        Ok(Self)
    }

    fn step(&mut self, message: wit::Message) -> Result<Vec<wit::Effect>, String> {
        Ok(vec![
            boundary::answer(message).unwrap_or_else(wit::Effect::Failed),
        ])
    }

    fn save(&self) {}

    fn restore((): ()) -> Result<Self, String> {
        Ok(Self)
    }
}

topsi_core::component!(Pkgm, wit, without config or state);
