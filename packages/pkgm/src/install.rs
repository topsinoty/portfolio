use crate::metadata::Lock;
use serde_json::json;

pub fn record_path(id: &str) -> String {
    format!("/usr/share/applications/{id}.json")
}

pub fn archive_path(sha256: &str) -> String {
    format!("/var/lib/pkg/{sha256}.zip")
}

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
        record["sha256"] = json!(item.archive.sha256);
        record["size"] = json!(item.archive.size);
        record["entry"] = json!(descriptor.entry);
        record["graphical"] = json!(descriptor.graphical);
        record["archive"] = json!(archive_path(&item.archive.sha256));
        let path = format!("/usr/local/bin/{}", app.command);
        let record_path = record_path(&descriptor.id);
        record["program"] = json!({
            "name": path,
            "path": record_path,
            "package": descriptor.id,
            "version": descriptor.version,
            "kind": "command",
            "uses": descriptor.uses,
        });
        record["binding"] = json!({
            "name": app.command,
            "package": descriptor.id,
            "path": path,
            "usage": app.command,
            "description": app.description,
            "graphical": descriptor.graphical,
        });
        files.push((record_path, record.to_string()));
    }
    files.push((
        "/var/lib/pkg/index.json".into(),
        json!(lock.packages).to_string(),
    ));
    serde_json::to_string(&files).map_err(|_| "INVALID_PLAN".into())
}
