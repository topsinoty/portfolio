mod apps;
mod archive;
mod definition;
mod install;
mod linker;
mod metadata;
mod provide;
mod resolver;
mod source;
mod validator;

use provide::Provider;

use serde::{Deserialize, Serialize};
use serde_bytes::ByteBuf;
use topsi_core::Package;
use tsify::Tsify;

#[derive(Clone, Serialize, Deserialize, Tsify)]
pub struct Config {}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Resolve {
        request: String,
    },
    Parse {
        kind: String,
        value: String,
    },
    VerifyLock {
        expected: String,
        bytes: Vec<u8>,
    },
    PackageKey {
        id: String,
        version: String,
    },
    InstallPlan {
        request: String,
    },
    Link {
        request: String,
    },
    Validate {
        kind: String,
        value: String,
    },
    ModulePlan {
        request: String,
    },
    CheckImports {
        declared: Vec<String>,
        actual: Vec<String>,
    },
    SourceAddress {
        source: source::Source,
        pinned: Option<String>,
    },
    AcceptRelease {
        id: String,
        source: source::Source,
        record: String,
    },
    Catalog {
        release: Box<metadata::Release>,
        descriptor: Box<metadata::Descriptor>,
    },
    Pack {
        files: Vec<(String, ByteBuf)>,
    },
    Unpack {
        bytes: ByteBuf,
    },
    Install {
        lock: String,
        entry: Box<metadata::CatalogEntry>,
        source: source::Source,
        reserved: Vec<String>,
        swappable: Vec<String>,
    },
    Uninstall {
        lock: String,
        id: String,
    },
    Provider {
        lock: String,
        interface: String,
    },
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
#[tsify(hashmap_as_object)]
pub enum Effect {
    Resolved { result: String },
    Parsed { item: Box<metadata::Metadata> },
    PackageKey { key: String },
    Planned { result: String },
    Linked { result: String },
    Validated { valid: bool },
    Failed { error: String },
    ModulePlan { result: String },
    ImportsAllowed { allowed: bool },
    SourceAddress { address: Option<String> },
    Packed { bytes: ByteBuf },
    Unpacked { files: Vec<(String, ByteBuf)> },
    Changes { changes: apps::Changes },
    Provider { provider: Option<Box<Provider>> },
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
            Message::Parse { kind, value } => {
                Ok(vec![match metadata::Metadata::parse(&kind, &value) {
                    Some(item) => Effect::Parsed {
                        item: Box::new(item),
                    },
                    None => Effect::Failed {
                        error: format!("INVALID_METADATA: {kind}"),
                    },
                }])
            }
            Message::VerifyLock { expected, bytes } => {
                Ok(vec![match metadata::Lock::verify(&expected, &bytes) {
                    Ok(lock) => Effect::Parsed {
                        item: Box::new(metadata::Metadata::Lock(lock)),
                    },
                    Err(error) => Effect::Failed { error },
                }])
            }
            Message::PackageKey { id, version } => Ok(vec![Effect::PackageKey {
                key: metadata::key(&id, &version),
            }]),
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
            Message::ModulePlan { request } => Ok(vec![match linker::module_plan(&request) {
                Ok(result) => Effect::ModulePlan { result },
                Err(error) => Effect::Failed { error },
            }]),
            Message::CheckImports { declared, actual } => Ok(vec![Effect::ImportsAllowed {
                allowed: actual.iter().all(|item| declared.contains(item)),
            }]),
            Message::SourceAddress { source, pinned } => Ok(vec![Effect::SourceAddress {
                address: source::address(&source.spec(), pinned.as_deref()),
            }]),
            Message::AcceptRelease { id, source, record } => {
                Ok(vec![match source::accept(&id, &source.spec(), &record) {
                    Ok(release) => Effect::Parsed {
                        item: Box::new(metadata::Metadata::Release(release)),
                    },
                    Err(error) => Effect::Failed { error },
                }])
            }
            Message::Catalog {
                release,
                descriptor,
            } => Ok(vec![match release.catalog(*descriptor).and_then(|entry| {
                entry
                    .valid()
                    .then_some(entry)
                    .ok_or("INVALID_RELEASE".into())
            }) {
                Ok(entry) => Effect::Parsed {
                    item: Box::new(metadata::Metadata::CatalogEntry(entry)),
                },
                Err(error) => Effect::Failed { error },
            }]),
            Message::Pack { files } => Ok(vec![match archive::pack(files) {
                Ok(bytes) => Effect::Packed { bytes },
                Err(error) => Effect::Failed { error },
            }]),
            Message::Unpack { bytes } => Ok(vec![match archive::unpack(&bytes) {
                Ok(files) => Effect::Unpacked { files },
                Err(error) => Effect::Failed { error },
            }]),
            Message::Install {
                lock,
                entry,
                source,
                reserved,
                swappable,
            } => Ok(vec![changed(apps::install(
                &lock, *entry, source, &reserved, &swappable,
            ))]),
            Message::Uninstall { lock, id } => Ok(vec![changed(apps::uninstall(&lock, &id))]),
            Message::Provider { lock, interface } => {
                Ok(vec![match provide::provider(&lock, &interface) {
                    Ok(provider) => Effect::Provider {
                        provider: provider.map(Box::new),
                    },
                    Err(error) => Effect::Failed { error },
                }])
            }
        }
    }

    fn save(&self) -> Self::State {
        State {}
    }
    fn restore(_: Self::State) -> Result<Self, Self::Error> {
        Ok(Self)
    }
}

fn changed(result: Result<apps::Changes, String>) -> Effect {
    match result {
        Ok(changes) => Effect::Changes { changes },
        Err(error) => Effect::Failed { error },
    }
}

topsi_core::export!(Pkgm);
