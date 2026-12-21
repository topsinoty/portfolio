use semver::Version;
use serde_json::Value;
use std::collections::BTreeSet;
use url::Url;

pub fn valid(kind: &str, text: &str) -> bool {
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
        "unique" => strings(&value).is_some_and(unique),
        "descriptor" => descriptor(&value),
        "catalogEntry" => catalog_entry(&value),
        "appRoute" => value.as_str().is_some_and(app_route),
        "appSelection" => app_selection(&value),
        "distro" => distro(&value),
        "lock" => lock(&value),
        "definition" => definition(&value),
        _ => false,
    }
}

fn identifier(value: &str) -> bool {
    value.len() <= 80
        && !["constructor", "prototype"].contains(&value)
        && value.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        && !value.ends_with('-')
        && !value.contains("--")
}

fn major(value: &str) -> bool {
    value.parse::<u64>().is_ok_and(|number| {
        number > 0 && number <= 9_007_199_254_740_991 && number.to_string() == value
    })
}

fn version(value: &str) -> bool {
    Version::parse(value).is_ok_and(|parsed| parsed.to_string() == value)
}

fn pair(value: &str, validate: fn(&str) -> bool) -> bool {
    let mut parts = value.split('@');
    parts.next().is_some_and(identifier)
        && parts.next().is_some_and(validate)
        && parts.next().is_none()
}

fn memory(value: &str) -> bool {
    value.strip_suffix("MB").is_some_and(major)
}

fn entry(value: &str) -> bool {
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

fn secure_address(value: &str) -> bool {
    Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.host_str().is_some()
    })
}

fn strings(value: &Value) -> Option<Vec<&str>> {
    value.as_array()?.iter().map(Value::as_str).collect()
}

fn unique(values: Vec<&str>) -> bool {
    values.iter().copied().collect::<BTreeSet<_>>().len() == values.len()
}

fn field_strings<'a>(value: &'a Value, field: &str) -> Option<Vec<&'a str>> {
    strings(value.get(field)?)
}

fn descriptor(value: &Value) -> bool {
    let Some(provides) = field_strings(value, "provides") else {
        return false;
    };
    let Some(commands) = field_strings(value, "commands") else {
        return false;
    };
    let Some(requires) = field_strings(value, "requires") else {
        return false;
    };
    let Some(uses) = field_strings(value, "uses") else {
        return false;
    };
    let Some(version) = value.get("version").and_then(Value::as_str) else {
        return false;
    };
    let app = provides.contains(&"app@1");
    !provides.is_empty()
        && unique(provides.clone())
        && requires.len() <= 64
        && unique(requires.clone())
        && uses.len() <= 64
        && unique(uses.clone())
        && commands.len() <= 64
        && unique(commands.clone())
        && commands.iter().all(|command| identifier(command))
        && provides
            .iter()
            .chain(requires.iter())
            .chain(uses.iter())
            .all(|name| pair(name, major))
        && value
            .get("id")
            .and_then(Value::as_str)
            .is_some_and(identifier)
        && value.get("stub").and_then(Value::as_bool) == Some(version == "0.0.1")
        && value
            .get("license")
            .and_then(Value::as_str)
            .is_some_and(text)
        && value
            .get("memory")
            .and_then(Value::as_str)
            .is_some_and(memory)
        && value
            .get("entry")
            .and_then(Value::as_str)
            .is_some_and(entry)
        && value
            .get("format")
            .and_then(Value::as_str)
            .is_some_and(|format| ["js-module", "js", "html", "wasm"].contains(&format))
        && (!app || provides.len() == 1 && !commands.is_empty())
}

fn catalog_entry(value: &Value) -> bool {
    descriptor(value)
        && value.get("repo").and_then(Value::as_str).is_some_and(text)
        && value
            .get("commit")
            .and_then(Value::as_str)
            .is_some_and(|hash| hex(hash, 40))
        && value
            .get("url")
            .and_then(Value::as_str)
            .is_some_and(secure_address)
        && value
            .get("size")
            .and_then(Value::as_u64)
            .is_some_and(|size| (1..=32_000_000).contains(&size))
        && value
            .get("sha256")
            .and_then(Value::as_str)
            .is_some_and(|hash| hex(hash, 64))
}

fn app_route(value: &str) -> bool {
    value
        .strip_prefix("/apps/")
        .and_then(|path| path.strip_suffix('/'))
        .is_some_and(identifier)
}

fn app_selection(value: &Value) -> bool {
    value
        .get("package")
        .and_then(Value::as_str)
        .is_some_and(|name| pair(name, version))
        && value
            .get("command")
            .and_then(Value::as_str)
            .is_some_and(identifier)
        && value
            .get("route")
            .and_then(Value::as_str)
            .is_some_and(app_route)
        && field_strings(value, "profiles")
            .is_some_and(|items| items.iter().all(|item| identifier(item)) && unique(items))
        && ["name", "description", "storage", "limits"]
            .iter()
            .all(|field| value.get(field).and_then(Value::as_str).is_some_and(text))
        && value.get("hidden").and_then(Value::as_bool).is_some()
}

fn distro(value: &Value) -> bool {
    let Some(apps) = value.get("apps").and_then(Value::as_array) else {
        return false;
    };
    let valid_keys = ["core", "build"].iter().all(|field| {
        field_strings(value, field)
            .is_some_and(|items| items.iter().all(|item| pair(item, version)))
    });
    let routes: Vec<&str> = apps
        .iter()
        .filter_map(|app| app.get("route").and_then(Value::as_str))
        .collect();
    let commands: Vec<&str> = apps
        .iter()
        .filter_map(|app| app.get("command").and_then(Value::as_str))
        .collect();
    valid_keys && apps.iter().all(app_selection) && unique(routes) && unique(commands)
}

fn lock(value: &Value) -> bool {
    value.get("version").and_then(Value::as_u64) == Some(1)
        && value
            .get("kind")
            .and_then(Value::as_str)
            .is_some_and(|kind| ["build", "browser"].contains(&kind))
        && value
            .get("selection")
            .and_then(Value::as_str)
            .is_some_and(|hash| hex(hash, 64))
        && value
            .get("packages")
            .and_then(Value::as_array)
            .is_some_and(|items| items.iter().all(catalog_entry))
        && value
            .get("apps")
            .and_then(Value::as_array)
            .is_some_and(|items| items.iter().all(app_selection))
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

fn text(value: &str) -> bool {
    !value.trim().is_empty() && value.trim().chars().count() <= 500 && value == value.trim()
}

fn hex(value: &str, length: usize) -> bool {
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
