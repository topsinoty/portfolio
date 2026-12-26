use crate::metadata::{Archive, CatalogEntry, Descriptor, LockKind, Packages, Wit};
use crate::resolver::resolve_lock;
use crate::source::address;
use serde::{Deserialize, Serialize};
use topsi_core::paths::compare_paths;

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Resolution {
    Pinned,
    Lock,
    Update,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Plan {
    packages: Packages,
    catalog: Vec<CatalogEntry>,
    resolution: Resolution,
}

#[derive(Serialize)]
struct Fetch {
    id: String,
    address: String,
}

impl Plan {
    fn pinned(&self, id: &str) -> Option<&CatalogEntry> {
        let held = self.resolution != Resolution::Update;
        self.catalog
            .iter()
            .find(|entry| held && entry.descriptor.id == id)
    }

    fn fetches(&self) -> Result<Vec<Fetch>, String> {
        let mut fetches = Vec::new();
        for (id, source) in &self.packages.sources {
            let pinned = self.pinned(id);
            let version = pinned.map(|entry| entry.descriptor.version.as_str());
            match address(&source.spec(), version) {
                None if pinned.is_some() => {}
                Some(found) if self.resolution != Resolution::Pinned => fetches.push(Fetch {
                    id: id.clone(),
                    address: found,
                }),
                _ => return Err(format!("SOURCE_CHANGED: {id}")),
            }
        }
        Ok(fetches)
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    #[serde(flatten)]
    plan: Plan,
    #[serde(default)]
    local: Option<Vec<(Descriptor, Wit)>>,
    fetched: Vec<CatalogEntry>,
}

#[derive(Serialize)]
struct Meta<'a> {
    packages: &'a [CatalogEntry],
}

pub fn fetches(text: &str) -> Result<String, String> {
    let plan: Plan = serde_json::from_str(text).map_err(|_| "INVALID_LOCK_REQUEST")?;
    serde_json::to_string(&plan.fetches()?).map_err(|_| "INVALID_LOCK_REQUEST".into())
}

fn published(template: &str, (item, wit): (Descriptor, Wit)) -> CatalogEntry {
    let url = template
        .replace("{key}", &item.key())
        .replace("{id}", &item.id);
    CatalogEntry {
        descriptor: item,
        archive: Archive { url },
        wit,
    }
}

fn pins(value: &impl Serialize) -> Result<String, String> {
    let sorted = serde_json::to_value(value).map_err(|_| "INVALID_LOCK")?;
    let text = serde_json::to_string_pretty(&sorted).map_err(|_| "INVALID_LOCK")?;
    Ok(format!("{text}\n"))
}

pub fn lock(text: &str) -> Result<String, String> {
    let request: Request = serde_json::from_str(text).map_err(|_| "INVALID_LOCK_REQUEST")?;
    let Request {
        plan,
        local,
        fetched,
    } = request;
    let sources = &plan.packages.sources;
    let mut packages: Vec<CatalogEntry> = match local {
        Some(local) => {
            if let Some((both, _)) = local
                .iter()
                .find(|(item, _)| sources.contains_key(&item.id))
            {
                return Err(format!("LOCAL_AND_SOURCED: {}", both.id));
            }
            let template = plan
                .packages
                .published
                .as_deref()
                .ok_or("NO_PUBLISHED_URL")?;
            local
                .into_iter()
                .map(|item| published(template, item))
                .collect()
        }
        None => plan
            .catalog
            .iter()
            .filter(|entry| !sources.contains_key(&entry.descriptor.id))
            .cloned()
            .collect(),
    };
    for id in sources.keys() {
        let found = fetched.iter().find(|entry| &entry.descriptor.id == id);
        let entry = found
            .or_else(|| plan.pinned(id))
            .ok_or(format!("MISSING_PACKAGE: {id}"))?;
        packages.push(entry.clone());
    }
    packages.sort_by(|left, right| {
        compare_paths(&left.descriptor.key(), &right.descriptor.key()).cmp(&0)
    });
    let build = resolve_lock(LockKind::Build, &plan.packages, packages.clone())?;
    let boot = resolve_lock(LockKind::Boot, &plan.packages, packages.clone())?;
    let files = [
        (
            "meta.json",
            pins(&Meta {
                packages: &packages,
            })?,
        ),
        ("build.lock", pins(&build)?),
        ("boot.lock", pins(&boot)?),
    ];
    serde_json::to_string(&files).map_err(|_| "INVALID_LOCK".into())
}

#[cfg(test)]
mod tests {
    use super::{fetches, lock};

    const ENTRY: &str = r#"{"id":"cow","version":"1.0.0","format":"component","provides":["cow@1"],"url":"https://a.test/cow.wasm"}"#;

    fn plan(version: &str, resolution: &str) -> String {
        format!(
            r#"{{"packages":{{"boot":["cow"],"build":[],"sources":{{"cow":{{"url":"https://a.test/release.json","version":"{version}"}}}}}},"catalog":[{ENTRY}],"resolution":"{resolution}"}}"#
        )
    }

    #[test]
    fn keeps_held_pins_and_fetches_changed_sources() {
        assert_eq!(fetches(&plan("1.0.0", "pinned")).as_deref(), Ok("[]"));
        assert_eq!(
            fetches(&plan("2.0.0", "lock")).as_deref(),
            Ok(r#"[{"id":"cow","address":"https://a.test/release.json"}]"#)
        );
        assert_eq!(
            fetches(&plan("2.0.0", "pinned")),
            Err("SOURCE_CHANGED: cow".into())
        );
    }

    #[test]
    fn pins_from_the_catalog_without_local_packages() {
        let request =
            plan("1.0.0", "lock").replace(r#","resolution""#, r#","fetched":[],"resolution""#);
        let files = lock(&request).unwrap_or_default();
        assert!(files.contains("meta.json") && files.contains("cow@1"));
        let local = request.replace(r#""fetched""#, r#""local":[],"fetched""#);
        assert_eq!(lock(&local), Err("NO_PUBLISHED_URL".into()));
    }
}
