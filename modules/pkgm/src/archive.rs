use crate::linker::{Executable, Import, link_imports};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use topsi_core::paths::compare_paths;

#[derive(Deserialize)]
struct Package {
    id: String,
    version: String,
    provides: Vec<String>,
    install: bool,
    source: String,
    imports: Vec<Import>,
}

#[derive(Deserialize)]
struct Entry {
    path: String,
    source: String,
    imports: Vec<Import>,
    #[serde(default)]
    library: Option<String>,
    #[serde(default)]
    adapter: Option<String>,
    #[serde(default)]
    program: bool,
}

#[derive(Deserialize)]
struct Request {
    packages: Vec<Package>,
    entries: Vec<Entry>,
}

#[derive(Serialize)]
struct ModuleFile {
    label: String,
    size: usize,
    imports: Vec<String>,
}

#[derive(Serialize)]
struct Installed {
    id: String,
    version: String,
}

#[derive(Serialize, Default)]
struct Archive {
    modules: Vec<ModuleFile>,
    paths: BTreeMap<String, Executable>,
    services: BTreeMap<String, String>,
    installed: BTreeMap<String, Installed>,
}

#[derive(Serialize)]
struct Built {
    archive: Archive,
    records: Vec<(String, String)>,
}

#[derive(Default)]
struct Builder {
    archive: Archive,
    records: BTreeMap<String, String>,
}

impl Builder {
    fn compile(
        &mut self,
        label: &str,
        source: &str,
        imports: &[Import],
        addresses: &BTreeMap<String, String>,
    ) -> Result<(), String> {
        let linked = link_imports(source, imports, addresses)?;
        let mut found: Vec<String> = Vec::new();
        for item in imports {
            if let Some(dependency) = addresses.get(item.specifier())
                && !found.contains(dependency)
            {
                found.push(dependency.clone());
            }
        }
        self.archive.modules.retain(|item| item.label != label);
        self.archive.modules.push(ModuleFile {
            label: label.to_owned(),
            size: linked.len(),
            imports: found,
        });
        self.records.insert(label.to_owned(), linked);
        Ok(())
    }
}

pub fn archive(text: &str) -> Result<String, String> {
    let request: Request = serde_json::from_str(text).map_err(|_| "INVALID_ARCHIVE_REQUEST")?;
    let mut builder = Builder::default();
    let mut addresses = BTreeMap::new();

    for item in &request.packages {
        let label = format!("/packages/{}", item.id);
        let services = builder.archive.services.clone();
        builder.compile(&label, &item.source, &item.imports, &services)?;
        if item.install {
            builder.records.remove(&label);
            let installed = Installed {
                id: item.id.clone(),
                version: item.version.clone(),
            };
            builder.archive.installed.insert(label.clone(), installed);
        }
        for name in &item.provides {
            addresses.insert(format!("@modules/{name}"), label.clone());
            builder
                .archive
                .services
                .insert(format!("topsi:{name}"), label.clone());
        }
    }

    for entry in &request.entries {
        builder.compile(&entry.path, &entry.source, &entry.imports, &addresses)?;
        if let Some(specifier) = &entry.library {
            addresses.insert(specifier.clone(), entry.path.clone());
        }
        if entry.program {
            let executable = match &entry.adapter {
                Some(adapter) => Executable {
                    entry: adapter.clone(),
                    target: Some(entry.path.clone()),
                },
                None => Executable {
                    entry: entry.path.clone(),
                    target: None,
                },
            };
            builder.archive.paths.insert(entry.path.clone(), executable);
        }
    }

    builder
        .archive
        .modules
        .sort_by(|left, right| compare_paths(&left.label, &right.label).cmp(&0));
    let built = Built {
        archive: builder.archive,
        records: builder.records.into_iter().collect(),
    };
    serde_json::to_string(&built).map_err(|_| "INVALID_ARCHIVE".into())
}
