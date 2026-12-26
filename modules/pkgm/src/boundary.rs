use crate::metadata::{self, Lock, Metadata};
use crate::source::Source;
use crate::wit::{self, Effect, Message};
use crate::{archive, component, installed, linker, lock, resolver, source};

pub fn answer(message: Message) -> Result<Effect, String> {
    Ok(match message {
        Message::Resolve(request) => Effect::Resolved(resolver::resolve(&request)?),
        Message::Parse(wit::Parse { kind, value }) => {
            let name = kind_name(kind);
            let item = Metadata::parse(name, &value).ok_or(format!("INVALID_METADATA: {name}"))?;
            Effect::Parsed(item.into())
        }
        Message::VerifyLock(wit::VerifyLock { expected, bytes }) => {
            Effect::Parsed(Metadata::Lock(Lock::verify(&expected, &bytes)?).into())
        }
        Message::PackageKey(wit::PackageKey { id, version }) => {
            Effect::PackageKey(metadata::key(&id, &version))
        }
        Message::Link(request) => Effect::Linked(linker::link(&request)?),
        Message::ModulePlan(request) => Effect::ModulePlan(linker::module_plan(&request)?),
        Message::Archive(request) => Effect::Archived(archive::archive(&request)?),
        Message::LockFetches(request) => Effect::LockFetches(lock::fetches(&request)?),
        Message::Lock(request) => Effect::Locked(lock::lock(&request)?),
        Message::SourceAddress(wit::SourceAddress { source, pinned }) => Effect::SourceAddress(
            source::address(&Source::from(source).spec(), pinned.as_deref()),
        ),
        Message::AppRecord(entry) => Effect::AppRecord(installed::record(&entry)?),
        Message::ReadApp(record) => Effect::App(installed::read(&record)?.into()),
        Message::Describe(wit::Describe {
            granted,
            interfaces,
        }) => Effect::Described(installed::describe(&granted, &interfaces)?),
        Message::Check(wit::Check {
            id,
            bytes,
            interfaces,
            brought,
            provides,
            granted,
        }) => {
            let named = [provides.as_slice(), granted.as_slice()].concat();
            let sources = component::available(&interfaces, &brought, &named)
                .map_err(|reason| format!("{id}: {reason}"))?;
            component::check(
                &bytes,
                &component::interfaces(&sources)?,
                &provides,
                &granted,
            )
            .map_err(|reason| format!("{id}: {reason}"))?;
            Effect::Checked
        }
        Message::AcceptRelease(wit::AcceptRelease {
            id,
            source,
            address,
            record,
            available,
        }) => {
            let spec = Source::from(source).spec();
            let (entry, fetch) =
                source::accept(id.as_deref(), &spec, &address, &record, &available)?;
            Effect::Accepted(wit::Accepted {
                entry: entry.into(),
                fetch,
            })
        }
        Message::Removable(wit::Removable { id, records }) => {
            installed::removable(&id, &records)?;
            Effect::Removable
        }
    })
}

fn kind_name(kind: wit::MetadataKind) -> &'static str {
    match kind {
        wit::MetadataKind::Descriptor => "descriptor",
        wit::MetadataKind::CatalogEntry => "catalogEntry",
        wit::MetadataKind::Packages => "packages",
        wit::MetadataKind::Lock => "lock",
        wit::MetadataKind::Definition => "definition",
    }
}
