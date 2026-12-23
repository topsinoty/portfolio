use crate::definition::{Access, Definition};
use crate::metadata::{
    Archive, CatalogEntry, Descriptor, Lock, LockKind, Metadata, PackageFormat, Packages, Release,
};
use crate::source::{Source, SourceSpec};
use crate::topsi::core::types::Access as WitAccess;
use crate::wit;

fn listed(items: Vec<String>) -> Option<Vec<String>> {
    (!items.is_empty()).then_some(items)
}

impl From<Metadata> for wit::Metadata {
    fn from(item: Metadata) -> Self {
        match item {
            Metadata::Descriptor(value) => Self::Descriptor(value.into()),
            Metadata::CatalogEntry(value) => Self::CatalogEntry(value.into()),
            Metadata::Release(value) => Self::Release(value.into()),
            Metadata::Packages(value) => Self::Packages(value.into()),
            Metadata::Lock(value) => Self::Lock(value.into()),
            Metadata::Definition(value) => Self::Definition(value.into()),
        }
    }
}

impl From<PackageFormat> for wit::PackageFormat {
    fn from(format: PackageFormat) -> Self {
        match format {
            PackageFormat::JsModule => Self::JsModule,
            PackageFormat::Js => Self::Js,
            PackageFormat::Html => Self::Html,
            PackageFormat::Wasm => Self::Wasm,
            PackageFormat::Component => Self::Component,
        }
    }
}

impl From<wit::PackageFormat> for PackageFormat {
    fn from(format: wit::PackageFormat) -> Self {
        match format {
            wit::PackageFormat::JsModule => Self::JsModule,
            wit::PackageFormat::Js => Self::Js,
            wit::PackageFormat::Html => Self::Html,
            wit::PackageFormat::Wasm => Self::Wasm,
            wit::PackageFormat::Component => Self::Component,
        }
    }
}

impl From<Descriptor> for wit::Descriptor {
    fn from(item: Descriptor) -> Self {
        Self {
            id: item.id,
            version: item.version,
            format: item.format.into(),
            entry: item.entry,
            provides: item.provides,
            requires: listed(item.requires),
            uses: listed(item.uses),
            commands: listed(item.commands),
            memory: item.memory,
            read: listed(item.read),
            write: listed(item.write),
        }
    }
}

impl From<wit::Descriptor> for Descriptor {
    fn from(item: wit::Descriptor) -> Self {
        Self {
            id: item.id,
            version: item.version,
            format: item.format.into(),
            entry: item.entry,
            provides: item.provides,
            requires: item.requires.unwrap_or_default(),
            uses: item.uses.unwrap_or_default(),
            commands: item.commands.unwrap_or_default(),
            memory: item.memory,
            read: item.read.unwrap_or_default(),
            write: item.write.unwrap_or_default(),
        }
    }
}

impl From<CatalogEntry> for wit::CatalogEntry {
    fn from(
        CatalogEntry {
            descriptor,
            archive,
        }: CatalogEntry,
    ) -> Self {
        let item = wit::Descriptor::from(descriptor);
        Self {
            id: item.id,
            version: item.version,
            format: item.format,
            entry: item.entry,
            provides: item.provides,
            requires: item.requires,
            uses: item.uses,
            commands: item.commands,
            memory: item.memory,
            read: item.read,
            write: item.write,
            url: archive.url,
            size: archive.size,
            sha256: archive.sha256,
        }
    }
}

impl From<Release> for wit::Release {
    fn from(
        Release {
            id,
            version,
            archive,
        }: Release,
    ) -> Self {
        Self {
            id,
            version,
            url: archive.url,
            size: archive.size,
            sha256: archive.sha256,
        }
    }
}

impl From<wit::Release> for Release {
    fn from(item: wit::Release) -> Self {
        Self {
            id: item.id,
            version: item.version,
            archive: Archive {
                url: item.url,
                size: item.size,
                sha256: item.sha256,
            },
        }
    }
}

impl From<Source> for wit::Source {
    fn from(source: Source) -> Self {
        match source {
            Source::Url(url) => Self::Url(url),
            Source::Spec(SourceSpec { url, version }) => {
                Self::Spec(wit::SourceSpec { url, version })
            }
        }
    }
}

impl From<wit::Source> for Source {
    fn from(source: wit::Source) -> Self {
        match source {
            wit::Source::Url(url) => Self::Url(url),
            wit::Source::Spec(wit::SourceSpec { url, version }) => {
                Self::Spec(SourceSpec { url, version })
            }
        }
    }
}

impl From<Packages> for wit::Packages {
    fn from(item: Packages) -> Self {
        Self {
            boot: item.boot,
            build: item.build,
            sources: (!item.sources.is_empty()).then(|| {
                item.sources
                    .into_iter()
                    .map(|(id, source)| (id, source.into()))
                    .collect()
            }),
        }
    }
}

impl From<Lock> for wit::Lock {
    fn from(item: Lock) -> Self {
        Self {
            version: item.version,
            kind: match item.kind {
                LockKind::Boot => wit::LockKind::Boot,
                LockKind::Build => wit::LockKind::Build,
            },
            packages: item.packages.into_iter().map(Into::into).collect(),
        }
    }
}

impl From<Definition> for wit::Definition {
    fn from(item: Definition) -> Self {
        Self {
            name: item.name,
            version: item.version,
            access: match item.access {
                Access::System => WitAccess::System,
                Access::Open => WitAccess::Open,
                Access::Declared => WitAccess::Declared,
                Access::Ask => WitAccess::Ask,
            },
            description: item.description,
            exports: item.exports,
            methods: item
                .methods
                .into_iter()
                .map(|(name, method)| {
                    let params = method.params.map(|params| params.into_iter().collect());
                    (
                        name,
                        wit::DefinitionMethod {
                            params,
                            result: method.result,
                        },
                    )
                })
                .collect(),
            events: item
                .events
                .into_iter()
                .map(|(name, event)| (name, event.data))
                .collect(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Descriptor, Metadata, wit};

    #[test]
    fn empty_lists_stay_absent_across_the_boundary() {
        let text = r#"{"id":"hello","version":"1.0.0","format":"component",
            "entry":"build/package.wasm","provides":["app@1"],"commands":["hello"]}"#;
        let Some(Metadata::Descriptor(item)) = Metadata::parse("descriptor", text) else {
            panic!("descriptor");
        };
        let crossed = wit::Descriptor::from(item);
        assert_eq!(crossed.requires, None);
        assert_eq!(crossed.commands, Some(vec!["hello".to_string()]));
        let back = Descriptor::from(crossed);
        assert!(back.requires.is_empty() && back.valid());
    }
}
