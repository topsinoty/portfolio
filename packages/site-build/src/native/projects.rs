use crate::{
    Code, Failure,
    input::{CONTENT_ROOT, Input},
    schema,
};
use serde_json::Value;
use std::collections::BTreeMap;

pub fn text<'a>(item: &'a Value, key: &str, path: &str) -> Result<&'a str, Failure> {
    item.get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| Failure::new(Code::Schema, path, format!("Expected {key}")))
}

pub fn strings(item: &Value, key: &str, path: &str) -> Result<Vec<String>, Failure> {
    let values = item
        .get(key)
        .and_then(Value::as_array)
        .ok_or_else(|| Failure::new(Code::Schema, path, format!("Expected {key}")))?;
    values
        .iter()
        .map(|value| {
            value
                .as_str()
                .map(str::to_owned)
                .ok_or_else(|| Failure::new(Code::Schema, path, format!("Expected {key} item")))
        })
        .collect()
}

pub fn index(items: &[Value], path: &str) -> Result<BTreeMap<String, Value>, Failure> {
    let mut result = BTreeMap::new();
    for item in items {
        let id = text(item, "id", path)?.to_owned();
        if result.insert(id.clone(), item.clone()).is_some() {
            return Err(Failure::new(Code::Ref, path, format!("Duplicate ID: {id}")));
        }
    }
    Ok(result)
}

pub fn resolve(index: &BTreeMap<String, Value>, id: &str, path: &str) -> Result<Value, Failure> {
    index
        .get(id)
        .cloned()
        .ok_or_else(|| Failure::new(Code::Ref, path, format!("Missing ID: {id}")))
}

pub fn dates(item: &Value, path: &str) -> Result<(), Failure> {
    let start = item
        .get("start")
        .and_then(Value::as_i64)
        .unwrap_or_default();
    let end = item.get("end").and_then(Value::as_i64).unwrap_or_default();
    if start > end {
        return Err(Failure::new(
            Code::Ref,
            path,
            "The end year precedes the start",
        ));
    }
    Ok(())
}

fn project(input: &Input, path: &str) -> Result<Value, Failure> {
    let source = input.text(path)?;
    let (front, body) = source
        .strip_prefix("+++\n")
        .and_then(|value| value.split_once("\n+++\n"))
        .ok_or_else(|| {
            Failure::new(
                Code::Parse,
                path,
                "Expected TOML front matter between +++ lines",
            )
        })?;
    let metadata: toml::Value = toml::from_str(front)
        .map_err(|error| Failure::new(Code::Parse, path, error.to_string()))?;
    let value = serde_json::to_value(metadata)
        .map_err(|error| Failure::new(Code::Parse, path, error.to_string()))?;
    let mut item = schema::validate(input, "project", path, value)?;
    let id = text(&item, "id", path)?.to_owned();
    if !path.ends_with(&format!("/{id}.md")) {
        return Err(Failure::new(
            Code::Ref,
            path,
            "Project ID must match its filename",
        ));
    }
    dates(&item, path)?;
    let fields = item
        .as_object_mut()
        .ok_or_else(|| Failure::new(Code::Schema, path, "Expected project"))?;
    fields.insert("body".to_owned(), Value::String(body.trim().to_owned()));
    fields.insert("source".to_owned(), Value::String(path.to_owned()));
    fields.insert("href".to_owned(), Value::String(format!("/projects/{id}/")));
    Ok(item)
}

pub fn read(input: &Input) -> Result<(Vec<Value>, BTreeMap<String, Value>), Failure> {
    let paths = input.under(&format!("{CONTENT_ROOT}projects/"), ".md");
    let projects: Vec<_> = paths
        .iter()
        .map(|path| project(input, path))
        .collect::<Result<_, _>>()?;
    let by_id = index(&projects, &format!("{CONTENT_ROOT}projects/"))?;
    Ok((projects, by_id))
}
