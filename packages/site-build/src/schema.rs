use crate::{Code, Failure, input::Input, rules};
use serde_json::Value;

fn invalid(path: &str, message: impl Into<String>) -> Failure {
    Failure::new(Code::Schema, path, message)
}

fn matches_type(value: &Value, kind: &str) -> bool {
    match kind {
        "object" => value.is_object(),
        "array" => value.is_array(),
        "string" => value.is_string(),
        "boolean" => value.is_boolean(),
        "integer" => value.as_i64().is_some(),
        "number" => value.is_number(),
        _ => false,
    }
}

fn limit(value: &Value, key: &str) -> Option<usize> {
    value
        .get(key)?
        .as_u64()
        .and_then(|number| usize::try_from(number).ok())
}

fn check(schema: &Value, value: &Value, path: &str, depth: usize) -> Result<(), Failure> {
    if depth > 12 {
        return Err(invalid(path, "Schema nesting limit exceeded"));
    }
    let rule = schema
        .as_object()
        .ok_or_else(|| invalid(path, "Invalid schema"))?;
    for key in rule.keys() {
        if !matches!(
            key.as_str(),
            "$schema"
                | "type"
                | "items"
                | "minItems"
                | "maxItems"
                | "properties"
                | "required"
                | "additionalProperties"
                | "enum"
                | "minLength"
                | "maxLength"
                | "minimum"
                | "exclusiveMinimum"
                | "exclusiveMaximum"
                | "maximum"
        ) {
            return Err(invalid(path, format!("Unsupported schema keyword: {key}")));
        }
    }
    if let Some(kind) = schema.get("type").and_then(Value::as_str)
        && !matches_type(value, kind)
    {
        return Err(invalid(path, format!("Expected {kind}")));
    }
    if let Some(choices) = schema.get("enum").and_then(Value::as_array)
        && !choices.contains(value)
    {
        return Err(invalid(path, "Unknown value"));
    }
    if let Some(text) = value.as_str() {
        let length = text.chars().count();
        if limit(schema, "minLength").is_some_and(|minimum| length < minimum)
            || limit(schema, "maxLength").is_some_and(|maximum| length > maximum)
        {
            return Err(invalid(path, "Invalid text length"));
        }
    }
    if let Some(number) = value.as_f64()
        && (schema
            .get("minimum")
            .and_then(Value::as_f64)
            .is_some_and(|minimum| number < minimum)
            || schema
                .get("maximum")
                .and_then(Value::as_f64)
                .is_some_and(|maximum| number > maximum)
            || schema
                .get("exclusiveMinimum")
                .and_then(Value::as_f64)
                .is_some_and(|minimum| number <= minimum)
            || schema
                .get("exclusiveMaximum")
                .and_then(Value::as_f64)
                .is_some_and(|maximum| number >= maximum))
    {
        return Err(invalid(path, "Number outside allowed range"));
    }
    if let Some(items) = value.as_array() {
        if limit(schema, "minItems").is_some_and(|minimum| items.len() < minimum)
            || limit(schema, "maxItems").is_some_and(|maximum| items.len() > maximum)
        {
            return Err(invalid(path, "Invalid list length"));
        }
        if let Some(item_schema) = schema.get("items") {
            for item in items {
                check(item_schema, item, path, depth + 1)?;
            }
        }
    }
    if let Some(fields) = value.as_object() {
        if let Some(required) = schema.get("required").and_then(Value::as_array) {
            for name in required.iter().filter_map(Value::as_str) {
                if !fields.contains_key(name) {
                    return Err(invalid(path, format!("Missing {name}")));
                }
            }
        }
        let properties = schema.get("properties").and_then(Value::as_object);
        for (name, field) in fields {
            if let Some(child) = properties.and_then(|rules| rules.get(name)) {
                check(child, field, path, depth + 1)?;
            } else if schema.get("additionalProperties") == Some(&Value::Bool(false)) {
                return Err(invalid(path, format!("Unknown field {name}")));
            }
        }
    }
    Ok(())
}

pub fn validate(input: &Input, kind: &str, path: &str, value: Value) -> Result<Value, Failure> {
    let schema = input.json(&format!("/srv/site/schema/{kind}.json"))?;
    check(&schema, &value, path, 0)?;
    rules::check(kind, &value, path)?;
    Ok(value)
}
