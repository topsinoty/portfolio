mod bounded;
mod context;
mod filters;
mod input;
mod model;
mod pages;
mod projects;
mod render;
mod rules;
mod schema;

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
pub struct BuildRequest {
    pub files: BTreeMap<String, Vec<u8>>,
    pub options: BuildOptions,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildOptions {
    pub profiles: serde_json::Value,
    pub source_date_epoch: i64,
    pub release_id: String,
    pub origin: String,
    pub base: String,
    pub features: BTreeMap<String, bool>,
}

#[derive(Serialize)]
pub struct Diagnostic {
    pub code: String,
    pub severity: &'static str,
    pub path: String,
    pub message: String,
    pub line: u32,
    pub column: u32,
}

pub struct Failure {
    pub code: &'static str,
    pub path: String,
    pub message: String,
}

impl Failure {
    pub fn new(code: &'static str, path: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code,
            path: path.into(),
            message: message.into(),
        }
    }
}

#[derive(Serialize)]
pub struct BuildResponse {
    pub files: BTreeMap<String, Vec<u8>>,
    pub diagnostics: Vec<Diagnostic>,
    pub ok: bool,
}

#[wasm_bindgen]
pub fn render(request: JsValue) -> Result<JsValue, JsValue> {
    let request: BuildRequest = serde_wasm_bindgen::from_value(request)
        .map_err(|error| JsValue::from_str(&error.to_string()))?;
    let result = build(request);
    serde_wasm_bindgen::to_value(&result).map_err(|error| JsValue::from_str(&error.to_string()))
}

pub fn build(request: BuildRequest) -> BuildResponse {
    match render::site(request) {
        Ok(files) => BuildResponse {
            files,
            diagnostics: Vec::new(),
            ok: true,
        },
        Err(error) => BuildResponse {
            files: BTreeMap::new(),
            diagnostics: vec![Diagnostic {
                code: error.code.to_owned(),
                severity: "error",
                path: error.path,
                message: error.message,
                line: 1,
                column: 1,
            }],
            ok: false,
        },
    }
}

#[cfg(test)]
mod tests;
