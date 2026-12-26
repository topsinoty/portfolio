use crate::validator::{address, identifier, major, memory, pair, scope, version};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[serde(deny_unknown_fields)]
pub struct Descriptor {
    pub id: String,
    pub version: String,
    pub format: PackageFormat,
    pub provides: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub requires: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub uses: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub commands: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub memory: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub read: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub write: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub interfaces: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[serde(rename_all = "kebab-case")]
pub enum PackageFormat {
    Component,
}

pub type Wit = Vec<(String, String)>;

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
            && self.memory.as_deref().is_none_or(memory)
            && !self.provides.is_empty()
            && self.requires.len() <= 64
            && self.uses.len() <= 64
            && self.commands.len() <= 64
            && unique(self.commands.iter())
            && self.commands.iter().all(|command| identifier(command))
            && [&self.provides, &self.requires, &self.uses]
                .iter()
                .all(|names| unique(names.iter()) && names.iter().all(|name| pair(name, major)))
            && [&self.read, &self.write].iter().all(|paths| {
                paths.len() <= 64 && unique(paths.iter()) && paths.iter().all(|path| scope(path))
            })
            && (!self.app() || !self.commands.is_empty())
            && self
                .interfaces
                .as_deref()
                .is_none_or(|folder| !folder.is_empty())
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CatalogEntry {
    #[serde(flatten)]
    pub descriptor: Descriptor,
    #[serde(flatten)]
    pub archive: Archive,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub wit: Wit,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Archive {
    pub url: String,
}

impl Archive {
    pub fn valid(&self) -> bool {
        address(&self.url)
    }
}

impl CatalogEntry {
    pub fn valid(&self) -> bool {
        self.descriptor.valid()
            && self.archive.valid()
            && self
                .wit
                .iter()
                .all(|(name, _)| self.descriptor.provides.contains(name))
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[serde(deny_unknown_fields)]
pub struct Release {
    #[serde(flatten)]
    pub descriptor: Descriptor,
    pub wasm: String,
}

impl Release {
    pub fn entry(self) -> Option<CatalogEntry> {
        let entry = CatalogEntry {
            descriptor: self.descriptor,
            archive: Archive { url: self.wasm },
            wit: Vec::new(),
        };
        entry.valid().then_some(entry)
    }
}

pub fn unique<T: Ord>(mut items: impl Iterator<Item = T>) -> bool {
    let mut seen = BTreeSet::new();
    items.all(|item| seen.insert(item))
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Packages {
    pub boot: Vec<String>,
    pub build: Vec<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub sources: BTreeMap<String, crate::source::Source>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub published: Option<String>,
}

impl Packages {
    pub fn valid(&self) -> bool {
        self.boot.iter().chain(&self.build).all(|item| {
            if self.sources.contains_key(item) {
                return true;
            }
            pair(item, version)
                && item
                    .split('@')
                    .next()
                    .is_some_and(|id| !self.sources.contains_key(id))
        }) && self.sources.iter().all(|(id, source)| source.valid(id))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LockKind {
    Boot,
    Build,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Lock {
    pub version: u8,
    pub kind: LockKind,
    pub packages: Vec<CatalogEntry>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Metadata {
    Descriptor(Descriptor),
    CatalogEntry(CatalogEntry),
    Packages(Packages),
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
            "packages" => serde_json::from_str::<Packages>(data)
                .ok()
                .filter(Packages::valid)
                .map(Self::Packages),
            "lock" => Lock::parse(data).ok().map(Self::Lock),
            "definition" => crate::definition::Definition::parse(data).map(Self::Definition),
            _ => None,
        }
    }
}
