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
        record["sha256"] = json!(item.archive.sha256);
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
