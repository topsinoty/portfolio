use crate::metadata::{CatalogEntry, Release};
use crate::validator::{address as valid_address, identifier, version};
use serde::{Deserialize, Serialize};
use url::Url;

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
    if pinned.is_some_and(|pin| spec.version == LATEST || spec.version == pin) {
        return None;
    }
    let url = Url::parse(&spec.url).ok()?;
    let segments: Vec<&str> = url
        .path_segments()?
        .filter(|part| !part.is_empty())
        .collect();
    let base = spec.url.trim_end_matches('/');
    Some(match (url.host_str(), segments.as_slice()) {
        (Some("github.com"), [_, _]) if spec.version == LATEST => {
            format!("{base}/releases/latest/download/release.json")
        }
        (Some("github.com"), [_, _]) => {
            format!("{base}/releases/download/{}/release.json", spec.version)
        }
        _ => format!("{base}/{}/release.json", spec.version),
    })
}

pub fn accept(id: Option<&str>, spec: &SourceSpec, record: &str) -> Result<CatalogEntry, String> {
    let mut value: serde_json::Value =
        serde_json::from_str(record).map_err(|_| "INVALID_RELEASE")?;
    if let Some(fields) = value.as_object_mut() {
        fields.remove("repo");
        fields.remove("commit");
    }
    let release: Release = serde_json::from_value(value).map_err(|_| "INVALID_RELEASE")?;
    let entry = release.entry().ok_or("INVALID_RELEASE")?;
    let found = &entry.descriptor;
    if let Some(id) = id.filter(|id| *id != found.id) {
        return Err(format!("WRONG_PACKAGE: {} is not {id}", found.id));
    }
    if spec.version != LATEST && found.version != spec.version {
        return Err(format!("WRONG_VERSION: {}", found.key()));
    }
    Ok(entry)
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
        let repo = "https://github.com/topsinoty/topsi-dmenu";
        assert_eq!(
            address(&spec(repo, "latest"), None).as_deref(),
            Some("https://github.com/topsinoty/topsi-dmenu/releases/latest/download/release.json")
        );
        assert_eq!(
            address(&spec(&format!("{repo}/"), "0.4.0"), Some("0.3.0")).as_deref(),
            Some("https://github.com/topsinoty/topsi-dmenu/releases/download/0.4.0/release.json")
        );
        assert_eq!(
            address(&spec("https://cdn.example/dmenu/", "1.0.0"), None).as_deref(),
            Some("https://cdn.example/dmenu/1.0.0/release.json")
        );
        assert_eq!(address(&spec(repo, "latest"), Some("0.4.0")), None);
        assert_eq!(address(&spec(repo, "0.4.0"), Some("0.4.0")), None);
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

    #[test]
    fn accepts() {
        let record = r#"{"id":"picker","version":"1.0.0","format":"component",
            "entry":"build/package.wasm","provides":["picker@1"],"wasm":"https://x.example/p.wasm"}"#
            .to_owned();
        let latest = spec("https://x.example", "latest");
        let entry = accept(None, &latest, &record).unwrap();
        assert_eq!(entry.archive.url, "https://x.example/p.wasm");
        assert!(accept(Some("picker"), &latest, &record).is_ok());
        let legacy = record.replace(r#"p.wasm""#, r#"p.wasm","repo":"a/b","commit":"c""#);
        assert!(accept(None, &latest, &legacy).is_ok());
        assert!(accept(Some("other"), &latest, &record).is_err());
        assert!(accept(None, &spec("https://x.example", "2.0.0"), &record).is_err());
        let extra = record.replace(r#"p.wasm""#, r#"p.wasm","url":"x""#);
        assert!(accept(None, &latest, &extra).is_err());
        let broken = record.replace("https://x.example/p.wasm", "not a url");
        assert!(accept(None, &latest, &broken).is_err());
        let invalid = record.replace(r#""provides":["picker@1"]"#, r#""provides":[]"#);
        assert!(accept(None, &latest, &invalid).is_err());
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
