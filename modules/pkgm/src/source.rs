use crate::metadata::{CatalogEntry, Release};
use crate::validator::{address as valid_address, identifier, version};
use serde::{Deserialize, Serialize};

const LATEST: &str = "latest";

fn latest() -> String {
    LATEST.into()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SourceSpec {
    pub url: String,
    #[serde(default = "latest")]
    pub version: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Source {
    Url(String),
    Spec(SourceSpec),
}

impl Source {
    pub fn spec(&self) -> SourceSpec {
        match self {
            Self::Url(url) => SourceSpec {
                url: url.clone(),
                version: latest(),
            },
            Self::Spec(spec) => spec.clone(),
        }
    }

    pub fn valid(&self, id: &str) -> bool {
        let spec = self.spec();
        identifier(id)
            && valid_address(&spec.url)
            && (spec.version == LATEST || version(&spec.version))
    }
}

pub fn address(spec: &SourceSpec, pinned: Option<&str>) -> Option<String> {
    let held = pinned.is_some_and(|pin| spec.version == LATEST || spec.version == pin);
    (!held).then(|| spec.url.clone())
}

fn joined(base: &url::Url, path: &str) -> Result<url::Url, String> {
    base.join(path)
        .map_err(|_| format!("INVALID_RELEASE: {path}"))
}

pub type Accepted = (CatalogEntry, Vec<(String, String)>);

pub fn accept(
    id: Option<&str>,
    spec: &SourceSpec,
    address: &str,
    record: &str,
    available: &[String],
) -> Result<Accepted, String> {
    let base = url::Url::parse(address).map_err(|_| "INVALID_RELEASE")?;
    let mut release: Release = serde_json::from_str(record).map_err(|_| "INVALID_RELEASE")?;
    release.wasm = joined(&base, &release.wasm)?.into();
    let folder = release.descriptor.interfaces.take();
    let entry = release.entry().ok_or("INVALID_RELEASE")?;
    let found = &entry.descriptor;
    if let Some(id) = id.filter(|id| *id != found.id) {
        return Err(format!("WRONG_PACKAGE: {} is not {id}", found.id));
    }
    if spec.version != LATEST && found.version != spec.version {
        return Err(format!("WRONG_VERSION: {}", found.key()));
    }
    let fetch = match folder {
        Some(folder) => {
            let root = joined(&base, &format!("{}/", folder.trim_end_matches('/')))?;
            let brought = found
                .provides
                .iter()
                .filter(|name| !available.contains(name));
            brought
                .map(|name| Ok((name.clone(), joined(&root, &format!("{name}.wit"))?.into())))
                .collect::<Result<_, String>>()?
        }
        None => Vec::new(),
    };
    Ok((entry, fetch))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec(url: &str, version: &str) -> SourceSpec {
        SourceSpec {
            url: url.into(),
            version: version.into(),
        }
    }

    #[test]
    fn addresses() {
        let url = "https://cdn.example/dmenu/package.toml";
        assert_eq!(address(&spec(url, "latest"), None).as_deref(), Some(url));
        assert_eq!(
            address(&spec(url, "0.4.0"), Some("0.3.0")).as_deref(),
            Some(url)
        );
        assert_eq!(address(&spec(url, "latest"), Some("0.4.0")), None);
        assert_eq!(address(&spec(url, "0.4.0"), Some("0.4.0")), None);
    }

    #[test]
    fn validates() {
        let short: Source = serde_json::from_str(r#""https://x.example""#).unwrap();
        assert!(short.valid("picker") && short.spec().version == "latest");
        assert!(Source::Url("http://x.example".into()).valid("picker"));
        assert!(!Source::Url("not a url".into()).valid("picker"));
        assert!(!Source::Spec(spec("https://x.example", "^1")).valid("picker"));
        assert!(serde_json::from_str::<Source>(r#"{"url":"https://x","tag":"1"}"#).is_err());
    }

    fn accepted(record: &str, available: &[&str]) -> Result<Accepted, String> {
        let names: Vec<String> = available.iter().map(|name| (*name).into()).collect();
        accept(
            None,
            &spec("https://x.example", "latest"),
            "https://x.example/picker/1.0.0/package.toml",
            record,
            &names,
        )
    }

    const RECORD: &str = r#"{"id":"picker","version":"1.0.0","format":"component",
        "provides":["app@1","picker@1"],"commands":["picker"],"wasm":"p.wasm"}"#;

    #[test]
    fn accepts() {
        let (entry, fetch) = accepted(RECORD, &[]).unwrap();
        assert_eq!(entry.archive.url, "https://x.example/picker/1.0.0/p.wasm");
        assert!(fetch.is_empty());
        let latest = spec("https://x.example", "latest");
        let address = "https://x.example/package.toml";
        assert!(accept(Some("picker"), &latest, address, RECORD, &[]).is_ok());
        assert!(accept(Some("other"), &latest, address, RECORD, &[]).is_err());
        let pinned = spec("https://x.example", "2.0.0");
        assert!(accept(None, &pinned, address, RECORD, &[]).is_err());
        let legacy = RECORD.replace(r#"p.wasm""#, r#"p.wasm","repo":"a/b""#);
        assert!(accepted(&legacy, &[]).is_err());
        let absolute = RECORD.replace("p.wasm", "https://cdn.example/p.wasm");
        let (entry, _) = accepted(&absolute, &[]).unwrap();
        assert_eq!(entry.archive.url, "https://cdn.example/p.wasm");
        let invalid = RECORD.replace(r#""provides":["app@1","picker@1"]"#, r#""provides":[]"#);
        assert!(accepted(&invalid, &[]).is_err());
    }

    #[test]
    fn fetches_the_interfaces_it_brings_relative_to_the_record() {
        let record = RECORD.replace(r#""wasm""#, r#""interfaces":"wit","wasm""#);
        let (entry, fetch) = accepted(&record, &["app@1"]).unwrap();
        assert_eq!(entry.descriptor.interfaces, None);
        assert_eq!(
            fetch,
            vec![(
                "picker@1".to_string(),
                "https://x.example/picker/1.0.0/wit/picker@1.wit".to_string()
            )]
        );
    }

    #[test]
    fn catalogs_parse() {
        let text = std::fs::read_to_string("../../os/var/lib/pkgm/meta.json").unwrap();
        let value: serde_json::Value = serde_json::from_str(&text).unwrap();
        for item in value["packages"].as_array().unwrap() {
            let entry = crate::metadata::Metadata::parse("catalogEntry", &item.to_string());
            assert!(entry.is_some());
        }
    }
}
