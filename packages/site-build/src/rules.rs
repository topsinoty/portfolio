use crate::{
    Code, Failure,
    input::{external_link, site_url},
};
use serde_json::Value;
use std::collections::BTreeSet;

fn invalid(path: &str, detail: &str) -> Failure {
    Failure::new(Code::Schema, path, detail)
}

fn text<'a>(item: &'a Value, key: &str, path: &str) -> Result<&'a str, Failure> {
    item.get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| invalid(path, &format!("Expected {key}")))
}

fn slug(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 80
        && !value.starts_with('-')
        && !value.ends_with('-')
        && !value.contains("--")
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

fn identifier(item: &Value, key: &str, path: &str) -> Result<(), Failure> {
    if !slug(text(item, key, path)?) {
        return Err(invalid(path, "Invalid identifier"));
    }
    Ok(())
}

fn external(item: &Value, key: &str, path: &str) -> Result<(), Failure> {
    if !external_link(text(item, key, path)?) {
        return Err(invalid(path, "Invalid external link"));
    }
    Ok(())
}

fn links(item: &Value, key: &str, path: &str) -> Result<(), Failure> {
    if let Some(values) = item.get(key).and_then(Value::as_array) {
        for link in values {
            let href = text(link, "href", path)?;
            if !external_link(href) && site_url(href, "/").is_err() {
                return Err(invalid(path, "Invalid link"));
            }
        }
    }
    Ok(())
}

fn unique(item: &Value, key: &str, path: &str, ids: bool) -> Result<(), Failure> {
    if let Some(values) = item.get(key).and_then(Value::as_array) {
        let mut seen = BTreeSet::new();
        for value in values {
            let Some(name) = value.as_str() else {
                return Err(invalid(path, "Expected identifier"));
            };
            if (ids && !slug(name)) || !seen.insert(name) {
                return Err(invalid(path, "Invalid or repeated identifier"));
            }
        }
    }
    Ok(())
}

pub fn check(kind: &str, value: &Value, path: &str) -> Result<(), Failure> {
    match kind {
        "site" => {
            external(value, "contact", path)?;
            links(value, "links", path)?;
            unique(value, "pinned", path, true)?;
            unique(value, "sections", path, false)?;
        }
        "profile" => unique(value, "sections", path, false)?,
        "project" => {
            identifier(value, "id", path)?;
            identifier(value, "artwork", path)?;
            links(value, "evidence", path)?;
            unique(value, "tools", path, true)?;
            unique(value, "related", path, true)?;
            if let Some(metrics) = value["metrics"].as_array() {
                for metric in metrics {
                    external(metric, "source", path)?;
                }
            }
        }
        "app" => {
            identifier(value, "id", path)?;
            identifier(value, "command", path)?;
            unique(value, "profiles", path, true)?;
            if value["profiles"].as_array().is_some_and(|profiles| {
                profiles.iter().any(|profile| {
                    !matches!(profile.as_str(), Some("default" | "recruiter" | "curious"))
                })
            }) {
                return Err(invalid(path, "Unknown app audience"));
            }
            let route = text(value, "route", path)?;
            if route != format!("/apps/{}/", text(value, "id", path)?) {
                return Err(invalid(path, "Invalid app route"));
            }
        }
        "timeline" | "tools" | "facts" => {
            if let Some(items) = value.as_array() {
                for item in items {
                    identifier(item, "id", path)?;
                    if kind == "timeline" {
                        unique(item, "projects", path, true)?;
                    }
                    if kind == "facts" {
                        identifier(item, "project", path)?;
                    }
                }
            }
        }
        "contributors" => {
            if let Some(items) = value.as_array() {
                for item in items {
                    external(item, "profile", path)?;
                    if let Some(pulls) = item["pulls"].as_array() {
                        for pull in pulls {
                            external(pull, "link", path)?;
                        }
                    }
                }
            }
        }
        _ => {}
    }
    Ok(())
}
