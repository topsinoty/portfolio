use serde::{Serialize, de::DeserializeOwned};
use std::fmt::Display;
use std::fs;
use tsify::Tsify;

pub use serde_json;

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
macro_rules! export {
    ($package:ty) => {
        #[wasm_bindgen::prelude::wasm_bindgen]
        pub struct Instance($package);

        #[wasm_bindgen::prelude::wasm_bindgen]
        impl Instance {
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

pub fn fixture<P: Package>(path: &str, config: P::Config, messages: Vec<P::Message>) {
    let mut package = P::new(
        serde_json::from_value(serde_json::json!(config))
            .unwrap_or_else(|error| panic!("{path}: {error}")),
    )
    .unwrap_or_else(|error| panic!("{path}: {error}"));
    let steps: Vec<_> = messages
        .iter()
        .map(|message| {
            let input = serde_json::from_value(serde_json::json!(message))
                .unwrap_or_else(|error| panic!("{path}: {error}"));
            let effects = package
                .step(input)
                .unwrap_or_else(|error| panic!("{path}: {error}"));
            serde_json::json!({ "message": message, "effects": effects, "state": package.save() })
        })
        .collect();
    let record = serde_json::json!({ "config": config, "steps": steps });
    let text = serde_json::to_string_pretty(&record).unwrap_or_default() + "\n";
    if std::env::var_os("UPDATE_FIXTURES").is_some() {
        fs::write(path, &text).unwrap_or_else(|error| panic!("{path}: {error}"));
    }
    let saved = fs::read_to_string(path).unwrap_or_default();
    assert!(saved == text, "{path} is stale; run with UPDATE_FIXTURES=1");
}
