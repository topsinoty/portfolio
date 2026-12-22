use crate::metadata::Lock;
use serde_json::json;

pub fn plan(request: &str) -> Result<String, String> {
    let lock = Lock::parse(request)?;
    let mut files = Vec::new();
    for app in &lock.apps {
        let item = lock
            .packages
            .iter()
            .find(|item| item.descriptor.key() == app.package)
            .ok_or("UNRESOLVED_APP")?;
        let descriptor = &item.descriptor;
        let mut record = json!(app);
        record["id"] = json!(descriptor.id);
        record["stub"] = json!(descriptor.stub);
        record["uses"] = json!(descriptor.uses);
        record["version"] = json!(descriptor.version);
        record["sha256"] = json!(item.sha256);
        files.push((
            format!("/usr/share/applications/{}.json", descriptor.id),
            record.to_string(),
        ));
    }
    files.push((
        "/var/lib/pkg/index.json".into(),
        json!(lock.packages).to_string(),
    ));
    serde_json::to_string(&files).map_err(|_| "INVALID_PLAN".into())
}

#[cfg(test)]
mod tests {
    use super::plan;
    use crate::{metadata::Lock, resolver::resolve};
    use serde_json::{Value, json};

    fn request() -> Value {
        let package = json!({
            "id": "notes", "version": "1.0.0", "stub": false, "provides": ["app@1"],
            "commands": ["notes"], "uses": [], "sha256": "a".repeat(64),
            "repo": "test/notes", "license":"MIT", "url":"https://example.test/notes",
            "commit":"b".repeat(40), "entry":"index.js", "memory":"4MB", "size":1,
            "format":"js-module", "requires":["fs@1"]
        });
        let mut fs = package.clone();
        fs["id"] = json!("fs");
        fs["provides"] = json!(["fs@1"]);
        fs["commands"] = json!([]);
        fs["requires"] = json!([]);
        json!({
            "kind":"browser",
            "catalog": [package, fs],
            "selection": {"core":["fs@1.0.0"],"build":[],
                "apps": [{ "package": "notes@1.0.0", "command": "notes", "route": "/apps/notes/",
                    "hidden": false, "profiles":[], "name":"Notes", "description":"Notes",
                    "storage":"none", "limits":"none" }]}
        })
    }

    #[test]
    fn install_plan_creates_application_records_and_package_index() {
        let lock = resolve(&request().to_string()).unwrap();
        let result = plan(&lock).expect("install plan");
        let files: Vec<Vec<String>> = serde_json::from_str(&result).expect("plan files");
        assert_eq!(files.len(), 2);
        assert_eq!(files[0][0], "/usr/share/applications/notes.json");
        assert!(files[0][1].contains("\"sha256\""));
        assert_eq!(files[1][0], "/var/lib/pkg/index.json");
    }

    #[test]
    fn resolution_rejects_bad_metadata_before_selecting_packages() {
        for (field, invalid) in [
            ("version", json!("latest")),
            ("unknown", json!(true)),
            ("entry", json!("/private")),
        ] {
            let mut input = request();
            input["kind"] = json!("build");
            input["catalog"][0][field] = invalid;
            assert!(resolve(&input.to_string()).is_err());
        }
    }

    #[test]
    fn lock_bytes_order_and_app_bindings_are_checked_before_installation() {
        let lock = resolve(&request().to_string()).unwrap();
        let mut value: Value = serde_json::from_str(&lock).unwrap();
        let mut bytes = serde_json::to_vec(&value).unwrap();
        assert!(Lock::verify(&lock, &bytes).is_ok());
        bytes.push(b' ');
        assert_eq!(
            Lock::verify(&lock, &bytes).unwrap_err(),
            "STALE_LOCK: browser"
        );
        value["packages"].as_array_mut().unwrap().reverse();
        assert_eq!(plan(&value.to_string()).unwrap_err(), "INVALID_ORDER");
        value["packages"].as_array_mut().unwrap().reverse();
        value["apps"][0]["command"] = json!("missing");
        assert!(plan(&value.to_string()).is_err());
    }
}
