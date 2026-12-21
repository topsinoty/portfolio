mod contract;
mod control;
mod leases;
mod model;
mod package;
mod paths;
mod process;
mod services;

const DENIED: &str = "PERMISSION_DENIED";
type Result<T> = std::result::Result<T, &'static str>;

use process::Processes;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Machine {
    processes: Processes,
    home: String,
    mounts: std::collections::BTreeSet<String>,
    services: services::Services,
}

#[wasm_bindgen]
impl Machine {
    #[wasm_bindgen(constructor)]
    pub fn new(home: String, version: String, now: f64) -> Self {
        Self {
            processes: Processes::new(version, now),
            home,
            mounts: std::collections::BTreeSet::new(),
            services: services::Services::default(),
        }
    }
}

#[cfg(test)]
mod tests;
