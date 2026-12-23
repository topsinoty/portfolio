mod contract;
pub mod edit;
pub mod journal;
mod package;
pub use contract::{CoreConfig, CoreEffect, CoreMessage, CoreState, CursorKeys, TerminalConstants};
pub mod paths;
mod rules;
pub mod system;
pub mod terminal;
mod watch;
pub use watch::WatchPolicy;

use serde::{Serialize, de::DeserializeOwned};
use std::fmt::Display;
use tsify::Tsify;

pub trait Value: Tsify + Serialize + DeserializeOwned {}

impl<T: Tsify + Serialize + DeserializeOwned> Value for T {}

pub trait Package: Sized {
    type Config: Value;
    type Message: Value;
    type Effect: Value;
    type State: Value;
    type Error: Display;

    fn new(config: Self::Config) -> Result<Self, Self::Error>;
    fn step(&mut self, message: Self::Message) -> Result<Vec<Self::Effect>, Self::Error>;
    fn save(&self) -> Self::State;
    fn restore(state: Self::State) -> Result<Self, Self::Error>;
}

#[macro_export]
macro_rules! export_as {
    ($package:ty, $instance:ident) => {
        #[wasm_bindgen::prelude::wasm_bindgen]
        pub struct $instance($package);

        #[wasm_bindgen::prelude::wasm_bindgen]
        impl $instance {
            #[wasm_bindgen(constructor)]
            pub fn new(
                config: tsify::Ts<<$package as $crate::Package>::Config>,
            ) -> Result<Self, wasm_bindgen::JsError> {
                let config = config.to_rust()?;
                <$package as $crate::Package>::new(config)
                    .map(Self)
                    .map_err(|error| wasm_bindgen::JsError::new(&error.to_string()))
            }

            pub fn step(
                &mut self,
                message: tsify::Ts<<$package as $crate::Package>::Message>,
            ) -> Result<Vec<tsify::Ts<<$package as $crate::Package>::Effect>>, wasm_bindgen::JsError>
            {
                let message = message.to_rust()?;
                let effects = <$package as $crate::Package>::step(&mut self.0, message)
                    .map_err(|error| wasm_bindgen::JsError::new(&error.to_string()))?;
                effects
                    .iter()
                    .map(|effect| Ok(tsify::Tsify::into_ts(effect)?))
                    .collect()
            }

            pub fn save(
                &self,
            ) -> Result<tsify::Ts<<$package as $crate::Package>::State>, wasm_bindgen::JsError> {
                Ok(tsify::Tsify::into_ts(&<$package as $crate::Package>::save(&self.0))?)
            }

            pub fn restore(
                state: tsify::Ts<<$package as $crate::Package>::State>,
            ) -> Result<Self, wasm_bindgen::JsError> {
                let state = state.to_rust()?;
                <$package as $crate::Package>::restore(state)
                    .map(Self)
                    .map_err(|error| wasm_bindgen::JsError::new(&error.to_string()))
            }
        }
    };
}

#[macro_export]
macro_rules! export {
    ($package:ty) => {
        $crate::export_as!($package, Instance);
    };
}
