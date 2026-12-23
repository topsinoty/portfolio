use crate::metadata::unique;
use crate::validator::identifier;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Access {
    System,
    Open,
    Declared,
    Ask,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DefinitionMethod {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub params: Option<BTreeMap<String, String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DefinitionEvent {
    pub data: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Definition {
    pub name: String,
    pub version: String,
    pub access: Access,
    pub description: String,
    pub exports: Vec<String>,
    #[serde(default)]
    pub methods: BTreeMap<String, DefinitionMethod>,
    #[serde(default)]
    pub events: BTreeMap<String, DefinitionEvent>,
}

fn kind(value: &str) -> bool {
    (1..=80).contains(&value.encode_utf16().count())
}

impl Definition {
    fn valid(&self) -> bool {
        identifier(&self.name)
            && !self.description.is_empty()
            && self.exports.iter().all(|name| !name.is_empty())
            && unique(self.exports.iter())
            && self.methods.values().all(|method| {
                method.result.as_deref().is_none_or(kind)
                    && method
                        .params
                        .iter()
                        .flat_map(BTreeMap::values)
                        .all(|value| kind(value))
            })
            && self.events.values().all(|event| kind(&event.data))
    }

    pub fn parse(data: &str) -> Option<Self> {
        let value = serde_json::from_str::<Value>(data).ok()?;
        if !crate::validator::definition(&value) {
            return None;
        }
        serde_json::from_value::<Self>(value.get("spec")?.clone())
            .ok()
            .filter(Self::valid)
    }
}
