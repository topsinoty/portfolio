use serde_json::{Value, json};

pub fn plan(request: &str) -> Result<String, String> {
    let lock: Value = serde_json::from_str(request).map_err(|_| "INVALID_LOCK".to_string())?;
    let packages = lock
        .get("packages")
        .and_then(Value::as_array)
        .ok_or("INVALID_LOCK")?;
    let apps = lock
        .get("apps")
        .and_then(Value::as_array)
        .ok_or("INVALID_LOCK")?;
    let mut files = Vec::new();
    for app in apps {
        let package = app
            .get("package")
            .and_then(Value::as_str)
            .ok_or("INVALID_APP")?;
        let item = packages
            .iter()
            .find(|item| key(item).as_deref() == Some(package))
            .ok_or("UNRESOLVED_APP")?;
        let provides_app = strings(item, "provides")?
            .iter()
            .any(|name| name == "app@1");
        let command = app
            .get("command")
            .and_then(Value::as_str)
            .ok_or("INVALID_APP")?;
        if !provides_app
            || !strings(item, "commands")?
                .iter()
                .any(|name| name == command)
        {
            return Err("UNRESOLVED_APP".into());
        }
        let mut record = app.as_object().cloned().ok_or("INVALID_APP")?;
        for field in ["id", "stub", "uses", "version", "sha256"] {
            record.insert(
                field.to_string(),
                item.get(field).cloned().ok_or("INVALID_PACKAGE")?,
            );
        }
        let content = serde_json::to_string(&record).map_err(|_| "INVALID_APP".to_string())?;
        let id = item
            .get("id")
            .and_then(Value::as_str)
            .ok_or("INVALID_PACKAGE")?;
        files.push(json!([
            format!("/usr/share/applications/{id}.json"),
            content
        ]));
    }
    let index = serde_json::to_string(packages).map_err(|_| "INVALID_LOCK".to_string())?;
    files.push(json!(["/var/lib/pkg/index.json", index]));
    serde_json::to_string(&files).map_err(|_| "INVALID_PLAN".into())
}

fn key(value: &Value) -> Option<String> {
    Some(format!(
        "{}@{}",
        value.get("id")?.as_str()?,
        value.get("version")?.as_str()?
    ))
}

fn strings(value: &Value, field: &str) -> Result<Vec<String>, String> {
    value
        .get(field)
        .and_then(Value::as_array)
        .ok_or("INVALID_PACKAGE")?
        .iter()
        .map(|part| {
            part.as_str()
                .map(str::to_string)
                .ok_or_else(|| "INVALID_PACKAGE".into())
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::plan;
    use serde_json::json;

    #[test]
    fn install_plan_creates_application_records_and_package_index() {
        let package = json!({
            "id": "notes", "version": "1.0.0", "stub": false, "provides": ["app@1"],
            "commands": ["notes"], "uses": [], "sha256": "a".repeat(64)
        });
        let request = json!({
            "packages": [package],
            "apps": [{ "package": "notes@1.0.0", "command": "notes", "route": "/apps/notes/" }]
        });
        let result = plan(&request.to_string()).expect("install plan");
        let files: Vec<Vec<String>> = serde_json::from_str(&result).expect("plan files");
        assert_eq!(files.len(), 2);
        assert_eq!(files[0][0], "/usr/share/applications/notes.json");
        assert!(files[0][1].contains("\"sha256\""));
        assert_eq!(files[1][0], "/var/lib/pkg/index.json");
    }
}
