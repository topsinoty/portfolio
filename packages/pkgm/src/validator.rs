use crate::metadata::{Metadata, unique};
use semver::Version;
use serde_json::Value;
use url::Url;

pub fn valid(kind: &str, text: &str) -> bool {
    if matches!(
        kind,
        "descriptor" | "catalogEntry" | "release" | "distro" | "lock" | "definition"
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
        "address" => value.as_str().is_some_and(address),
        "unique" => value.as_array().is_some_and(|items| {
            items.iter().all(Value::is_string) && unique(items.iter().filter_map(Value::as_str))
        }),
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

pub fn scope(value: &str) -> bool {
    let path = value.strip_prefix('~').unwrap_or(value);
    let parts = |path: &str| {
        path.split('/')
            .skip(1)
            .all(|part| !part.is_empty() && part != "." && part != "..")
    };
    value.len() <= 1024 && (value == "~" || path == "/" || path.starts_with('/') && parts(path))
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

pub fn address(value: &str) -> bool {
    Url::parse(value).is_ok()
}

pub fn definition(value: &Value) -> bool {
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
    use super::scope;
    use crate::metadata::Descriptor;

    #[test]
    fn scopes_are_absolute_or_home_paths() {
        for good in ["/", "~", "~/", "/etc", "~/.local/state/app"] {
            assert!(scope(good), "{good}");
        }
        for bad in ["", "etc", "/etc/../x", "~/./x", "//x", "/x/", "~x"] {
            assert!(!scope(bad), "{bad}");
        }
    }

    #[test]
    fn apps_need_a_command_and_valid_scopes() {
        let app: Descriptor = serde_json::from_str(
            r#"{"id":"hello","version":"1.0.0","stub":false,"license":"MIT","format":"js-module",
            "entry":"index.js","provides":["app@1"],"requires":[],"uses":["display@1"],
            "commands":["hello"],"read":["~"],"write":["~/.local/state/hello"]}"#,
        )
        .unwrap();
        assert!(app.valid());
        assert!(
            !Descriptor {
                commands: vec![],
                ..app.clone()
            }
            .valid()
        );
        assert!(
            !Descriptor {
                write: vec!["../x".into()],
                ..app
            }
            .valid()
        );
    }
}
