use crate::validator::{
    app_route, entry, hex, identifier, major, memory, pair, secure_address, version,
};
use serde::{Deserialize, Deserializer, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use tsify::Tsify;

fn text<'de, D: Deserializer<'de>>(input: D) -> Result<String, D::Error> {
    let source = String::deserialize(input)?;
    let value = source.trim();
    if value.is_empty() || value.encode_utf16().count() > 500 {
        return Err(serde::de::Error::custom("INVALID_TEXT"));
    }
    Ok(value.to_string())
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(deny_unknown_fields)]
pub struct Descriptor {
    pub id: String,
    pub version: String,
    pub stub: bool,
    #[serde(deserialize_with = "text")]
    pub license: String,
    pub format: PackageFormat,
    pub entry: String,
    pub provides: Vec<String>,
    pub requires: Vec<String>,
    pub uses: Vec<String>,
    pub commands: Vec<String>,
    pub memory: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "kebab-case")]
pub enum PackageFormat {
    JsModule,
    Js,
    Html,
    Wasm,
}

pub fn key(id: &str, version: &str) -> String {
    format!("{id}@{version}")
}

impl Descriptor {
    pub fn key(&self) -> String {
        key(&self.id, &self.version)
    }

    pub fn app(&self) -> bool {
        self.provides.iter().any(|name| name == "app@1")
    }

    pub fn valid(&self) -> bool {
        identifier(&self.id)
            && version(&self.version)
            && self.stub == (self.version == "0.0.1")
            && memory(&self.memory)
            && entry(&self.entry)
            && !self.provides.is_empty()
            && self.requires.len() <= 64
            && self.uses.len() <= 64
            && self.commands.len() <= 64
            && unique(self.commands.iter())
            && self.commands.iter().all(|command| identifier(command))
            && [&self.provides, &self.requires, &self.uses]
                .iter()
                .all(|names| unique(names.iter()) && names.iter().all(|name| pair(name, major)))
            && (!self.app() || self.provides.len() == 1 && !self.commands.is_empty())
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(deny_unknown_fields)]
pub struct CatalogEntry {
    #[serde(flatten)]
    pub descriptor: Descriptor,
    #[serde(deserialize_with = "text")]
    pub repo: String,
    pub commit: String,
    pub url: String,
    pub size: u32,
    pub sha256: String,
}

impl CatalogEntry {
    pub fn valid(&self) -> bool {
        self.descriptor.valid()
            && hex(&self.commit, 40)
            && secure_address(&self.url)
            && (1..=32_000_000).contains(&self.size)
            && hex(&self.sha256, 64)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(deny_unknown_fields)]
pub struct AppSelection {
    pub package: String,
    pub command: String,
    pub route: String,
    pub profiles: Vec<String>,
    pub hidden: bool,
    #[serde(deserialize_with = "text")]
    pub name: String,
    #[serde(deserialize_with = "text")]
    pub description: String,
    #[serde(deserialize_with = "text")]
    pub storage: String,
    #[serde(deserialize_with = "text")]
    pub limits: String,
}

impl AppSelection {
    fn valid(&self) -> bool {
        pair(&self.package, version)
            && identifier(&self.command)
            && app_route(&self.route)
            && unique(self.profiles.iter())
            && self.profiles.iter().all(|item| identifier(item))
    }
}

pub fn valid_apps(apps: &[AppSelection]) -> bool {
    apps.iter().all(AppSelection::valid)
        && unique(apps.iter().map(|app| &app.route))
        && unique(apps.iter().map(|app| &app.command))
        && unique(apps.iter().map(|app| &app.package))
}

pub fn unique<T: Ord>(mut items: impl Iterator<Item = T>) -> bool {
    let mut seen = BTreeSet::new();
    items.all(|item| seen.insert(item))
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(deny_unknown_fields)]
#[tsify(hashmap_as_object)]
pub struct Distro {
    pub core: Vec<String>,
    pub build: Vec<String>,
    pub apps: Vec<AppSelection>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    #[tsify(optional)]
    pub sources: BTreeMap<String, crate::source::Source>,
}

impl Distro {
    pub fn valid(&self) -> bool {
        self.core.iter().chain(&self.build).all(|item| {
            if self.sources.contains_key(item) {
                return true;
            }
            pair(item, version)
                && item
                    .split('@')
                    .next()
                    .is_some_and(|id| !self.sources.contains_key(id))
        }) && valid_apps(&self.apps)
            && self.sources.iter().all(|(id, source)| source.valid(id))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "lowercase")]
pub enum LockKind {
    Browser,
    Build,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(deny_unknown_fields)]
pub struct Lock {
    #[tsify(type = "1")]
    pub version: u8,
    pub kind: LockKind,
    pub selection: String,
    pub packages: Vec<CatalogEntry>,
    pub apps: Vec<AppSelection>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Metadata {
    Descriptor(Descriptor),
    CatalogEntry(CatalogEntry),
    AppSelection(AppSelection),
    Distro(Distro),
    Lock(Lock),
    Definition(crate::definition::Definition),
}

impl Metadata {
    pub fn parse(kind: &str, data: &str) -> Option<Self> {
        match kind {
            "descriptor" => serde_json::from_str::<Descriptor>(data)
                .ok()
                .filter(Descriptor::valid)
                .map(Self::Descriptor),
            "catalogEntry" => serde_json::from_str::<CatalogEntry>(data)
                .ok()
                .filter(CatalogEntry::valid)
                .map(Self::CatalogEntry),
            "appSelection" => serde_json::from_str::<AppSelection>(data)
                .ok()
                .filter(AppSelection::valid)
                .map(Self::AppSelection),
            "distro" => serde_json::from_str::<Distro>(data)
                .ok()
                .filter(Distro::valid)
                .map(Self::Distro),
            "lock" => Lock::parse(data).ok().map(Self::Lock),
            "definition" => crate::definition::Definition::parse(data).map(Self::Definition),
            _ => None,
        }
    }
}
