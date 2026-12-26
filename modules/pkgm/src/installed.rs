use crate::definition::Definition;
use crate::metadata::CatalogEntry;
use crate::wit;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Grants {
    pub read: Vec<String>,
    pub write: Vec<String>,
    pub uses: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct App {
    pub entry: CatalogEntry,
    pub granted: Grants,
}

fn asked(entry: &CatalogEntry) -> Grants {
    let descriptor = &entry.descriptor;
    Grants {
        read: descriptor.read.clone(),
        write: descriptor.write.clone(),
        uses: descriptor.uses.clone(),
    }
}

fn allowed(asked: Vec<String>, given: &[String]) -> Vec<String> {
    asked
        .into_iter()
        .filter(|name| given.contains(name))
        .collect()
}

fn app(entry: CatalogEntry) -> Result<CatalogEntry, String> {
    if !entry.valid() {
        return Err("INVALID_METADATA: catalogEntry".into());
    }
    if !entry.descriptor.app() {
        return Err(format!("NOT_AN_APP: {}", entry.descriptor.id));
    }
    Ok(entry)
}

pub fn record(entry: &str) -> Result<String, String> {
    let entry = app(serde_json::from_str(entry).map_err(|_| "INVALID_METADATA: catalogEntry")?)?;
    let granted = asked(&entry);
    serde_json::to_string(&App { entry, granted }).map_err(|error| error.to_string())
}

pub fn read(record: &str) -> Result<App, String> {
    let App { entry, granted } = serde_json::from_str(record).map_err(|_| "INVALID_APP_RECORD")?;
    let entry = app(entry)?;
    let wanted = asked(&entry);
    let granted = Grants {
        read: allowed(wanted.read, &granted.read),
        write: allowed(wanted.write, &granted.write),
        uses: allowed(wanted.uses, &granted.uses),
    };
    Ok(App { entry, granted })
}

pub fn removable(id: &str, records: &[String]) -> Result<(), String> {
    let apps = records
        .iter()
        .map(|text| read(text).map(|app| app.entry))
        .collect::<Result<Vec<_>, _>>()?;
    let (leaving, staying): (Vec<_>, Vec<_>) = apps
        .into_iter()
        .partition(|entry| entry.descriptor.id == id);
    let brings = |entry: &CatalogEntry, name: &str| entry.wit.iter().any(|(item, _)| item == name);
    for (name, _) in leaving.iter().flat_map(|entry| &entry.wit) {
        let still_brought = staying.iter().any(|entry| brings(entry, name));
        let user = staying.iter().find(|entry| {
            let item = &entry.descriptor;
            [&item.provides, &item.requires, &item.uses]
                .iter()
                .any(|names| names.contains(name))
        });
        if let Some(user) = user.filter(|_| !still_brought) {
            return Err(format!("IN_USE: {name} by {}", user.descriptor.id));
        }
    }
    Ok(())
}

pub fn describe(granted: &wit::Grants, interfaces: &[(String, String)]) -> Result<String, String> {
    let paths = [("read", &granted.read), ("write", &granted.write)]
        .into_iter()
        .filter(|(_, values)| !values.is_empty())
        .map(|(kind, values)| format!("  {kind}: {}\n", values.join(", ")));
    let meanings = interfaces
        .iter()
        .map(|(name, data)| {
            Definition::parse(data)
                .map(|item| format!("  {name}: {}\n", item.description))
                .ok_or(format!("INVALID_METADATA: {name}"))
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(paths.chain(meanings).collect())
}

impl From<App> for wit::App {
    fn from(App { entry, granted }: App) -> Self {
        Self {
            entry: entry.into(),
            granted: wit::Grants {
                read: granted.read,
                write: granted.write,
                uses: granted.uses,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ENTRY: &str = r#"{"id":"hello","version":"1.0.0","format":"component",
        "provides":["app@1"],"commands":["hello"],
        "read":["~"],"uses":["display@1"],"url":"https://x.example/hello.wasm"}"#;

    #[test]
    fn records_grant_only_what_the_app_asks_for() {
        let text = record(ENTRY).unwrap();
        let app = read(&text).unwrap();
        assert_eq!(app.granted.read, ["~"]);
        assert_eq!(app.granted.uses, ["display@1"]);
        let widened = text.replace(
            r#""uses":["display@1"]}"#,
            r#""uses":["display@1","session@1"]}"#,
        );
        assert_eq!(read(&widened).unwrap().granted.uses, ["display@1"]);
        let library = ENTRY.replace(r#"["app@1"]"#, r#"["picker@1"]"#);
        assert!(record(&library).unwrap_err().starts_with("NOT_AN_APP"));
        assert!(read("{}").is_err());
    }

    fn installed(id: &str, provides: &str, extra: &str) -> String {
        let entry = ENTRY
            .replace(r#""hello""#, &format!(r#""{id}""#))
            .replace(r#"["app@1"]"#, provides)
            .replace(r#""url""#, &format!(r#"{extra}"url""#));
        record(&entry).unwrap()
    }

    #[test]
    fn refuses_to_remove_an_interface_another_app_still_names() {
        let picker = r#""wit":[["picker@1","package topsi:picker@1.0.0;"]],"#;
        let provider = installed("pick", r#"["app@1","picker@1"]"#, picker);
        let user = installed("use", r#"["app@1"]"#, r#""requires":["picker@1"],"#);
        let records = [provider.clone(), user];
        assert_eq!(
            removable("pick", &records).unwrap_err(),
            "IN_USE: picker@1 by use"
        );
        assert!(removable("use", &records).is_ok());
        assert!(removable("pick", &[provider]).is_ok());
    }

    #[test]
    fn describes_what_an_app_asks_for() {
        let granted = wit::Grants {
            read: vec!["~".into()],
            write: vec![],
            uses: vec!["display@1".into()],
        };
        let display = r#"{"contract":"display@1",
            "wit":"/// Draws a window\npackage topsi:display@1.0.0;"}"#;
        let text = describe(&granted, &[("display@1".into(), display.into())]).unwrap();
        assert_eq!(text, "  read: ~\n  display@1: Draws a window\n");
        assert!(describe(&granted, &[("display@1".into(), "{}".into())]).is_err());
    }
}
