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

wit_bindgen::generate!({
    path: ["../../os/share/interfaces/core@1.wit", "../../os/share/interfaces/site@1.wit"],
    world: "topsi:site/site-builder",
    generate_all,
});

use exports::topsi::site::site as wit;
use serde_json::Value;
use std::collections::BTreeMap;
use topsi::core::types::Profiles;
use topsi_core::Package;

pub struct BuildOptions {
    pub profiles: Value,
    pub source_date_epoch: i64,
    pub release_id: String,
    pub origin: String,
    pub base: String,
    pub features: BTreeMap<String, bool>,
}

#[derive(Clone, Copy)]
pub enum Code {
    Parse,
    Schema,
    Ref,
    Fact,
    Template,
    Missing,
    Profile,
    Path,
    Limit,
    Todo,
}

impl From<Code> for wit::Code {
    fn from(code: Code) -> Self {
        match code {
            Code::Parse => Self::Parse,
            Code::Schema => Self::Schema,
            Code::Ref => Self::Ref,
            Code::Fact => Self::Fact,
            Code::Template => Self::Template,
            Code::Missing => Self::Missing,
            Code::Profile => Self::Profile,
            Code::Path => Self::Path,
            Code::Limit => Self::Limit,
            Code::Todo => Self::Todo,
        }
    }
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

pub struct SiteBuild;

impl Package for SiteBuild {
    type Config = ();
    type Message = wit::Message;
    type Effect = wit::Effect;
    type State = ();
    type Error = String;

    fn new((): ()) -> Result<Self, String> {
        Ok(Self)
    }

    fn step(&mut self, message: wit::Message) -> Result<Vec<wit::Effect>, String> {
        let wit::Message::Build(request) = message;
        Ok(vec![wit::Effect::Built(build(request))])
    }

    fn save(&self) {}

    fn restore((): ()) -> Result<Self, String> {
        Ok(Self)
    }
}

topsi_core::component!(SiteBuild, wit, without config or state);

fn options(value: wit::BuildOptions) -> BuildOptions {
    BuildOptions {
        profiles: match value.profiles {
            Profiles::All => Value::from("all"),
            Profiles::Only(names) => Value::from(names),
        },
        source_date_epoch: value.source_date_epoch,
        release_id: value.release_id,
        origin: value.origin,
        base: value.base,
        features: value.features.into_iter().collect(),
    }
}

fn build(request: wit::BuildRequest) -> wit::BuildResponse {
    match render::site(
        request.files.into_iter().collect(),
        options(request.options),
    ) {
        Ok(files) => wit::BuildResponse {
            files: files.into_iter().collect(),
            diagnostics: Vec::new(),
            ok: true,
        },
        Err(error) => wit::BuildResponse {
            files: Vec::new(),
            diagnostics: vec![wit::Diagnostic {
                code: error.code.into(),
                severity: wit::Severity::Error,
                path: error.path,
                message: error.message,
                line: 1,
                column: 1,
            }],
            ok: false,
        },
    }
}
