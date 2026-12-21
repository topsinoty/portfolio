mod resolver;

use serde::{Deserialize, Serialize};
use topsi_core::Package;
use tsify::Tsify;

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct Config {}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Message {
    Resolve { request: String },
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Effect {
    Resolved { result: String },
    Failed { error: String },
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct State {}

pub struct Pkgm;

impl Package for Pkgm {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = State;
    type Error = std::convert::Infallible;

    fn new(_: Self::Config) -> Result<Self, Self::Error> {
        Ok(Self)
    }

    fn step(&mut self, message: Self::Message) -> Result<Vec<Self::Effect>, Self::Error> {
        match message {
            Message::Resolve { request } => Ok(vec![match resolver::resolve(&request) {
                Ok(result) => Effect::Resolved { result },
                Err(error) => Effect::Failed { error },
            }]),
        }
    }

    fn save(&self) -> Self::State {
        State {}
    }
    fn restore(_: Self::State) -> Result<Self, Self::Error> {
        Ok(Self)
    }
}

topsi_core::export!(Pkgm);
