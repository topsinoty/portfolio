use crate::metadata::{Metadata, unique};
use semver::Version;
use serde_json::Value;
use url::Url;

pub fn valid(kind: &str, text: &str) -> bool {
    if matches!(
        kind,
        "descriptor" | "catalogEntry" | "appSelection" | "distro" | "lock"
    ) {
        return Metadata::parse(kind, text).is_some();
    }
    let Ok(value) = serde_json::from_str::<Value>(text) else {
        return false;
    };
    match kind {
        "identifier" => value.as_str().is_some_and(identifier),
        "major" => value.as_str().is_some_and(major),
        "version" => value.as_str().is_some_and(version),
        "interfaceName" => value.as_str().is_some_and(|name| pair(name, major)),
        "selection" => value.as_str().is_some_and(|name| pair(name, version)),
        "memory" => value.as_str().is_some_and(memory),
        "entry" => value.as_str().is_some_and(entry),
        "fileHash" => value.as_str().is_some_and(|hash| hex(hash, 64)),
        "commitHash" => value.as_str().is_some_and(|hash| hex(hash, 40)),
        "secureAddress" => value.as_str().is_some_and(secure_address),
        "unique" => value.as_array().is_some_and(|items| {
            items.iter().all(Value::is_string) && unique(items.iter().filter_map(Value::as_str))
        }),
        "appRoute" => value.as_str().is_some_and(app_route),
        "definition" => definition(&value),
        _ => false,
    }
}

pub fn identifier(value: &str) -> bool {
    value.len() <= 80
        && !["constructor", "prototype"].contains(&value)
        && value.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        && !value.ends_with('-')
        && !value.contains("--")
}

pub fn major(value: &str) -> bool {
    value.parse::<u64>().is_ok_and(|number| {
        number > 0 && number <= 9_007_199_254_740_991 && number.to_string() == value
    })
}

pub fn version(value: &str) -> bool {
    Version::parse(value).is_ok_and(|parsed| parsed.to_string() == value)
}

pub fn pair(value: &str, validate: fn(&str) -> bool) -> bool {
    let mut parts = value.split('@');
    parts.next().is_some_and(identifier)
        && parts.next().is_some_and(validate)
        && parts.next().is_none()
}

pub fn memory(value: &str) -> bool {
    value.strip_suffix("MB").is_some_and(major)
}

pub fn entry(value: &str) -> bool {
    !value.is_empty()
        && !value.starts_with('/')
        && !value.contains(['%', '?', '#'])
        && value
            .split('/')
            .all(|part| !part.is_empty() && part != "." && part != "..")
        && !value
            .chars()
            .any(|character| character < ' ' || character == '\\' || character == '\u{7f}')
}

pub fn secure_address(value: &str) -> bool {
    Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.host_str().is_some()
    })
}

pub fn app_route(value: &str) -> bool {
    value
        .strip_prefix("/apps/")
        .and_then(|path| path.strip_suffix('/'))
        .is_some_and(identifier)
}

fn definition(value: &Value) -> bool {
    let Some(spec) = value.get("spec") else {
        return false;
    };
    let Some(contract) = value.get("contract").and_then(Value::as_str) else {
        return false;
    };
    let Some(name) = spec.get("name").and_then(Value::as_str) else {
        return false;
    };
    let Some(version) = spec.get("version").and_then(Value::as_str) else {
        return false;
    };
    let mut parts = version.split('.');
    let major_part = parts.next().unwrap_or_default();
    let minor = parts.next().unwrap_or_default();
    parts.next().is_none()
        && major(major_part)
        && minor
            .parse::<u64>()
            .is_ok_and(|value| value <= 9_007_199_254_740_991 && value.to_string() == minor)
        && contract == format!("{name}@{major_part}")
}

pub fn hex(value: &str, length: usize) -> bool {
    value.len() == length
        && value
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase())
}

#[cfg(test)]
mod tests {
    use super::{valid, version};

    #[test]
    fn package_names_and_versions_are_canonical_and_urls_are_credential_free() {
        assert!(valid("identifier", r#""web-editor""#));
        assert!(!valid("identifier", r#""../editor""#));
        assert!(version("1.2.3-beta.1+build.4"));
        assert!(!version("v1.2.3"));
        assert!(valid("secureAddress", r#""https://example.test/pkg""#));
        assert!(!valid(
            "secureAddress",
            r#""https://user@example.test/pkg""#
        ));
    }
}
