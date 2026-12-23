use crate::metadata::{self, Lock, Metadata, Release};
use crate::source::Source;
use crate::wit::{self, Effect, Message};
use crate::{archive, linker, resolver, source};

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
        Message::CheckImports(wit::CheckImports { declared, actual }) => {
            Effect::ImportsAllowed(actual.iter().all(|item| declared.contains(item)))
        }
        Message::SourceAddress(wit::SourceAddress { source, pinned }) => Effect::SourceAddress(
            source::address(&Source::from(source).spec(), pinned.as_deref()),
        ),
        Message::AcceptRelease(wit::AcceptRelease { id, source, record }) => {
            let release = source::accept(&id, &Source::from(source).spec(), &record)?;
            Effect::Parsed(Metadata::Release(release).into())
        }
        Message::Catalog(wit::Catalog {
            release,
            descriptor,
        }) => {
            let entry = Release::from(release).catalog(descriptor.into())?;
            if !entry.valid() {
                return Err("INVALID_RELEASE".into());
            }
            Effect::Parsed(Metadata::CatalogEntry(entry).into())
        }
        Message::Pack(files) => Effect::Packed(archive::pack(files)?),
        Message::Unpack(bytes) => Effect::Unpacked(archive::unpack(&bytes)?),
    })
}

fn kind_name(kind: wit::MetadataKind) -> &'static str {
    match kind {
        wit::MetadataKind::Descriptor => "descriptor",
        wit::MetadataKind::CatalogEntry => "catalogEntry",
        wit::MetadataKind::Release => "release",
        wit::MetadataKind::Packages => "packages",
        wit::MetadataKind::Lock => "lock",
        wit::MetadataKind::Definition => "definition",
    }
}
