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
use serde_bytes::ByteBuf;
use std::collections::BTreeMap;
use topsi_core::Package;
use tsify::Tsify;

type Files = BTreeMap<String, ByteBuf>;

#[derive(Serialize, Deserialize, Tsify)]
pub struct BuildRequest {
    #[tsify(type = "Map<string, Uint8Array>")]
    pub files: Files,
    pub options: BuildOptions,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct BuildOptions {
    #[tsify(type = "\"all\" | ReadonlyArray<string>")]
    pub profiles: serde_json::Value,
    pub source_date_epoch: i64,
    pub release_id: String,
    pub origin: String,
    pub base: String,
    #[tsify(type = "Record<string, boolean>")]
    pub features: BTreeMap<String, bool>,
}

#[derive(Clone, Copy, Serialize, Deserialize, Tsify)]
pub enum Code {
    #[serde(rename = "E_PARSE")]
    Parse,
    #[serde(rename = "E_SCHEMA")]
    Schema,
    #[serde(rename = "E_REF")]
    Ref,
    #[serde(rename = "E_FACT")]
    Fact,
    #[serde(rename = "E_TEMPLATE")]
    Template,
    #[serde(rename = "E_MISSING")]
    Missing,
    #[serde(rename = "E_PROFILE")]
    Profile,
    #[serde(rename = "E_PATH")]
    Path,
    #[serde(rename = "E_LIMIT")]
    Limit,
    #[serde(rename = "E_TODO")]
    Todo,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Severity {
    Error,
    Warning,
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct Diagnostic {
    pub code: Code,
    pub severity: Severity,
    pub path: String,
    pub message: String,
    pub line: u32,
    pub column: u32,
}

pub struct Failure {
    pub code: Code,
    pub path: String,
    pub message: String,
}

impl Failure {
    pub fn new(code: Code, path: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code,
            path: path.into(),
            message: message.into(),
        }
    }
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct BuildResponse {
    #[tsify(type = "Map<string, Uint8Array>")]
    pub files: Files,
    pub diagnostics: Vec<Diagnostic>,
    pub ok: bool,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Build(BuildRequest),
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Built(BuildResponse),
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct SiteBuild {}

impl Package for SiteBuild {
    type Config = SiteBuild;
    type Message = Message;
    type Effect = Effect;
    type State = SiteBuild;
    type Error = String;

    fn new(config: SiteBuild) -> Result<Self, String> {
        Ok(config)
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, String> {
        let Message::Build(request) = message;
        Ok(vec![Effect::Built(build(request))])
    }

    fn save(&self) -> SiteBuild {
        SiteBuild {}
    }

    fn restore(state: SiteBuild) -> Result<Self, String> {
        Ok(state)
    }
}

topsi_core::export!(SiteBuild);

fn build(request: BuildRequest) -> BuildResponse {
    let files = request
        .files
        .into_iter()
        .map(|(path, bytes)| (path, bytes.into_vec()))
        .collect();
    match render::site(files, request.options) {
        Ok(files) => BuildResponse {
            files: files
                .into_iter()
                .map(|(path, bytes)| (path, ByteBuf::from(bytes)))
                .collect(),
            diagnostics: Vec::new(),
            ok: true,
        },
        Err(error) => BuildResponse {
            files: Files::new(),
            diagnostics: vec![Diagnostic {
                code: error.code,
                severity: Severity::Error,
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
