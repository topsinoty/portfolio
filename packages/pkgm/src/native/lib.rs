mod install;
mod linker;
mod resolver;
mod validator;

use serde::{Deserialize, Serialize};
use topsi_core::Package;
use tsify::Tsify;

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct Config {}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Message {
    Resolve { request: String },
    InstallPlan { request: String },
    Link { request: String },
    Validate { kind: String, value: String },
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Effect {
    Resolved { result: String },
    Planned { result: String },
    Linked { result: String },
    Validated { valid: bool },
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
            Message::InstallPlan { request } => Ok(vec![match install::plan(&request) {
                Ok(result) => Effect::Planned { result },
                Err(error) => Effect::Failed { error },
            }]),
            Message::Link { request } => Ok(vec![match linker::link(&request) {
                Ok(result) => Effect::Linked { result },
                Err(error) => Effect::Failed { error },
            }]),
            Message::Validate { kind, value } => Ok(vec![Effect::Validated {
                valid: validator::valid(&kind, &value),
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
