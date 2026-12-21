use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Deserialize)]
struct Request {
    kind: String,
    selection: Value,
    catalog: Vec<Value>,
}

#[derive(Serialize)]
struct Lock {
    version: u8,
    kind: String,
    selection: String,
    packages: Vec<Value>,
    apps: Vec<Value>,
}

pub fn resolve(text: &str) -> Result<String, String> {
    let request: Request = serde_json::from_str(text).map_err(|_| "INVALID_REQUEST".to_string())?;
    let mut catalog_keys = BTreeSet::new();
    for entry in &request.catalog {
        let key = package_key(entry).ok_or("INVALID_CATALOG")?;
        if !catalog_keys.insert(key) {
            return Err("DUPLICATE_CATALOG_ENTRY".into());
        }
    }
    let selection_bytes =
        serde_json::to_vec(&request.selection).map_err(|_| "INVALID_SELECTION".to_string())?;
    let selection_hash = hex(&Sha256::digest(selection_bytes));
    let apps = if request.kind == "browser" {
        request
            .selection
            .get("apps")
            .and_then(Value::as_array)
            .cloned()
            .ok_or("INVALID_SELECTION")?
    } else {
        Vec::new()
    };
    let field = if request.kind == "browser" {
        "core"
    } else {
        "build"
    };
    let keys = request
        .selection
        .get(field)
        .and_then(Value::as_array)
        .ok_or("INVALID_SELECTION")?;
    let mut app_routes = BTreeSet::new();
    let mut app_commands = BTreeSet::new();
    for app in &apps {
        let route = app
            .get("route")
            .and_then(Value::as_str)
            .ok_or("INVALID_SELECTION")?;
        let command = app
            .get("command")
            .and_then(Value::as_str)
            .ok_or("INVALID_SELECTION")?;
        if !app_routes.insert(route) || !app_commands.insert(command) {
            return Err("DUPLICATE_APP".into());
        }
    }
    let mut selected = Vec::new();
    for key in keys
        .iter()
        .chain(apps.iter().filter_map(|app| app.get("package")))
    {
        let wanted = key.as_str().ok_or("INVALID_SELECTION")?;
        let found = request
            .catalog
            .iter()
            .find(|entry| package_key(entry).as_deref() == Some(wanted))
            .ok_or_else(|| format!("MISSING_PACKAGE: {wanted}"))?;
        let app = apps
            .iter()
            .find(|app| app.get("package").and_then(Value::as_str) == Some(wanted));
        let provides_app = strings(found, "provides")?
            .iter()
            .any(|value| value == "app@1");
        if let Some(app) = app {
            let command = app
                .get("command")
                .and_then(Value::as_str)
                .ok_or("INVALID_SELECTION")?;
            if !provides_app
                || !strings(found, "commands")?
                    .iter()
                    .any(|value| value == command)
            {
                return Err(format!("INVALID_SELECTION: {wanted}"));
            }
        } else if provides_app {
            return Err(format!("INVALID_SELECTION: {wanted}"));
        }
        selected.push(found.clone());
    }
    let packages = order(selected)?;
    serde_json::to_string(&Lock {
        version: 1,
        kind: request.kind,
        selection: selection_hash,
        packages,
        apps,
    })
    .map_err(|_| "INVALID_LOCK".to_string())
}

fn package_key(value: &Value) -> Option<String> {
    Some(format!(
        "{}@{}",
        value.get("id")?.as_str()?,
        value.get("version")?.as_str()?
    ))
}

fn order(packages: Vec<Value>) -> Result<Vec<Value>, String> {
    let mut entries = BTreeMap::new();
    let mut services: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut commands = BTreeSet::new();
    for item in packages {
        let id = item
            .get("id")
            .and_then(Value::as_str)
            .ok_or("INVALID_CATALOG")?
            .to_string();
        if entries.insert(id.clone(), item.clone()).is_some() {
            return Err("DUPLICATE_ID".into());
        }
        for command in strings(&item, "commands")? {
            if !commands.insert(command.clone()) {
                return Err("DUPLICATE_COMMAND".into());
            }
        }
        for service in strings(&item, "provides")? {
            let providers = services.entry(service.clone()).or_default();
            if !providers.is_empty()
                && !["program@1", "command@1", "app@1"].contains(&service.as_str())
            {
                return Err(format!("MULTIPLE_PROVIDERS: {service}"));
            }
            providers.push(id.clone());
        }
    }
    let mut done = BTreeSet::new();
    let mut active = BTreeSet::new();
    let mut result = Vec::new();
    for id in entries.keys() {
        visit(id, &entries, &services, &mut active, &mut done, &mut result)?;
    }
    Ok(result)
}

fn visit(
    id: &str,
    entries: &BTreeMap<String, Value>,
    services: &BTreeMap<String, Vec<String>>,
    active: &mut BTreeSet<String>,
    done: &mut BTreeSet<String>,
    result: &mut Vec<Value>,
) -> Result<(), String> {
    if done.contains(id) {
        return Ok(());
    }
    if !active.insert(id.to_string()) {
        return Err(format!("CYCLE: {id}"));
    }
    let item = entries
        .get(id)
        .ok_or_else(|| format!("MISSING_PACKAGE: {id}"))?;
    for service in strings(item, "requires")? {
        let providers = services
            .get(&service)
            .ok_or_else(|| format!("{id}: MISSING_SERVICE: {service}"))?;
        for provider in providers {
            visit(provider, entries, services, active, done, result)?;
        }
    }
    active.remove(id);
    done.insert(id.to_string());
    result.push(item.clone());
    Ok(())
}

fn strings(value: &Value, field: &str) -> Result<Vec<String>, String> {
    value
        .get(field)
        .and_then(Value::as_array)
        .ok_or("INVALID_CATALOG")?
        .iter()
        .map(|part| {
            part.as_str()
                .map(str::to_string)
                .ok_or_else(|| "INVALID_CATALOG".into())
        })
        .collect()
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}
