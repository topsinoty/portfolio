use crate::{BuildOptions, Code, Failure};
use serde_json::Value;
use std::collections::BTreeMap;
use url::Url;

const CONTENT: &str = "/srv/site/content/";
const TEMPLATES: &str = "/srv/site/templates/";

pub struct Input {
    pub files: BTreeMap<String, Vec<u8>>,
}

pub fn is_path(path: &str) -> bool {
    path.starts_with('/')
        && !path.ends_with('/')
        && !path.contains('\\')
        && path
            .split('/')
            .skip(1)
            .all(|part| !matches!(part, "" | "." | ".."))
}

pub fn external_link(value: &str) -> bool {
    if value.trim() != value {
        return false;
    }
    Url::parse(value).is_ok_and(|url| {
        matches!(url.scheme(), "https" | "mailto")
            && url.username().is_empty()
            && url.password().is_none()
    })
}

pub fn site_url(value: &str, base: &str) -> Result<String, Failure> {
    if value.starts_with('#') {
        return Ok(value.to_owned());
    }
    if !value.starts_with('/') || value.starts_with("//") || value.contains('\\') {
        return Err(Failure::new(Code::Path, value, "Invalid internal URL"));
    }
    let url = Url::parse(&format!("https://site.invalid{value}"))
        .map_err(|error| Failure::new(Code::Path, value, error.to_string()))?;
    let raw = value.split(['?', '#']).next().unwrap_or("");
    if url.path() != raw || raw != "/" && !is_path(raw.trim_end_matches('/')) {
        return Err(Failure::new(Code::Path, value, "Invalid internal URL"));
    }
    Ok(format!("{base}{}", &value[1..]))
}

impl Input {
    pub fn new(
        files: BTreeMap<String, Vec<u8>>,
        options: BuildOptions,
    ) -> Result<(Self, BuildOptions), Failure> {
        if !options.base.starts_with('/') || !options.base.ends_with('/') {
            return Err(Failure::new(
                Code::Path,
                &options.base,
                "Invalid output base",
            ));
        }
        site_url(&options.base, "/")?;
        let origin = Url::parse(&options.origin)
            .map_err(|error| Failure::new(Code::Path, "/", error.to_string()))?;
        if !matches!(origin.scheme(), "http" | "https")
            || origin.origin().ascii_serialization() != options.origin
        {
            return Err(Failure::new(Code::Path, "/", "Expected an HTTP origin"));
        }
        if !(0..=8_640_000_000_000).contains(&options.source_date_epoch) {
            return Err(Failure::new(Code::Schema, "/", "Invalid sourceDateEpoch"));
        }
        if !is_path(&format!("/{}", options.release_id)) || options.release_id.contains('/') {
            return Err(Failure::new(Code::Path, "/", "Invalid release ID"));
        }
        if files.len() > 2000 {
            return Err(Failure::new(Code::Limit, "/", "Too many input files"));
        }
        let mut size = 0;
        for (path, bytes) in &files {
            if !is_path(path) {
                return Err(Failure::new(Code::Path, path, "Invalid file path"));
            }
            size += bytes.len();
            if bytes.len() > 2_000_000 || size > 32_000_000 {
                return Err(Failure::new(Code::Limit, path, "Input size limit exceeded"));
            }
        }
        Ok((Self { files }, options))
    }

    pub fn bytes(&self, path: &str) -> Result<&[u8], Failure> {
        self.files
            .get(path)
            .map(Vec::as_slice)
            .ok_or_else(|| Failure::new(Code::Missing, path, "Required file is missing"))
    }

    pub fn text(&self, path: &str) -> Result<String, Failure> {
        let text = std::str::from_utf8(self.bytes(path)?)
            .map_err(|error| Failure::new(Code::Parse, path, error.to_string()))?;
        Ok(text.replace("\r\n", "\n").replace('\r', "\n"))
    }

    pub fn json(&self, path: &str) -> Result<Value, Failure> {
        serde_json::from_str(&self.text(path)?)
            .map_err(|error| Failure::new(Code::Parse, path, error.to_string()))
    }

    pub fn under(&self, root: &str, suffix: &str) -> Vec<String> {
        self.files
            .keys()
            .filter(|path| path.starts_with(root) && path.ends_with(suffix))
            .cloned()
            .collect()
    }

    pub fn templates(&self) -> Result<BTreeMap<String, String>, Failure> {
        self.under(TEMPLATES, ".liquid")
            .into_iter()
            .map(|path| {
                self.text(&path)
                    .map(|text| (path[TEMPLATES.len()..].to_owned(), text))
            })
            .collect()
    }
}

pub const CONTENT_ROOT: &str = CONTENT;
pub const TEMPLATE_ROOT: &str = TEMPLATES;
