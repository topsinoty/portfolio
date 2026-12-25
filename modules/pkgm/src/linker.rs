use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Deserialize)]
struct ModulePlanRequest {
    path: String,
    paths: BTreeMap<String, Executable>,
    modules: Vec<ModuleFile>,
}

#[derive(Deserialize, serde::Serialize)]
pub struct Executable {
    pub entry: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
}

#[derive(Deserialize)]
struct ModuleFile {
    label: String,
    imports: Vec<String>,
}

#[derive(serde::Serialize)]
struct ModulePlan {
    executable: Executable,
    modules: Vec<String>,
}

pub fn module_plan(text: &str) -> Result<String, String> {
    let request: ModulePlanRequest =
        serde_json::from_str(text).map_err(|_| "INVALID_MODULE_PLAN")?;
    let executable = request
        .paths
        .get(&request.path)
        .ok_or_else(|| format!("NOT_EXECUTABLE: {}", request.path))?;
    let available: BTreeMap<_, _> = request
        .modules
        .iter()
        .map(|item| (item.label.as_str(), item))
        .collect();
    let mut keys = Vec::new();
    let mut pending = BTreeMap::new();
    fn add(
        key: &str,
        available: &BTreeMap<&str, &ModuleFile>,
        pending: &mut BTreeMap<String, bool>,
        keys: &mut Vec<String>,
    ) -> Result<(), String> {
        if pending.contains_key(key) {
            return Ok(());
        }
        let item = available
            .get(key)
            .ok_or_else(|| format!("UNRESOLVED_MODULE: {key}"))?;
        pending.insert(key.to_owned(), true);
        keys.push(key.to_owned());
        for dependency in &item.imports {
            add(dependency, available, pending, keys)?;
        }
        Ok(())
    }
    add(&executable.entry, &available, &mut pending, &mut keys)?;
    if let Some(target) = &executable.target {
        add(target, &available, &mut pending, &mut keys)?;
    }
    let plan = ModulePlan {
        executable: Executable {
            entry: executable.entry.clone(),
            target: executable.target.clone(),
        },
        modules: keys,
    };
    serde_json::to_string(&plan).map_err(|_| "INVALID_MODULE_PLAN".into())
}

#[derive(Deserialize)]
struct Request {
    source: String,
    imports: Vec<Import>,
    addresses: BTreeMap<String, String>,
}

impl Import {
    pub fn specifier(&self) -> &str {
        &self.specifier
    }
}

#[derive(Deserialize)]
pub struct Import {
    kind: String,
    specifier: String,
    start: usize,
    end: usize,
}

pub fn link(text: &str) -> Result<String, String> {
    let request: Request = serde_json::from_str(text).map_err(|_| "INVALID_LINK_REQUEST")?;
    link_imports(&request.source, &request.imports, &request.addresses)
}

pub fn link_imports(
    source: &str,
    imports: &[Import],
    addresses: &BTreeMap<String, String>,
) -> Result<String, String> {
    let mut result = String::new();
    let mut position = 0;
    for item in imports {
        if item.kind == "import-meta" {
            continue;
        }
        if item.kind != "static" && item.kind != "reexport-star" {
            return Err("DYNAMIC_DEPENDENCY".into());
        }
        if item.start < position || item.end < item.start {
            return Err("INVALID_IMPORT_RANGE".into());
        }
        let address = addresses
            .get(&item.specifier)
            .ok_or_else(|| format!("UNDECLARED_DEPENDENCY: {}", item.specifier))?;
        let start = byte_index(source, item.start).ok_or("INVALID_IMPORT_RANGE")?;
        let end = byte_index(source, item.end).ok_or("INVALID_IMPORT_RANGE")?;
        let previous = byte_index(source, position).ok_or("INVALID_IMPORT_RANGE")?;
        result.push_str(&source[previous..start]);
        result.push_str(address);
        position = item.end;
        if end < start {
            return Err("INVALID_IMPORT_RANGE".into());
        }
    }
    let tail = byte_index(source, position).ok_or("INVALID_IMPORT_RANGE")?;
    result.push_str(&source[tail..]);
    Ok(result)
}

fn byte_index(source: &str, position: usize) -> Option<usize> {
    let mut units = 0;
    for (index, character) in source.char_indices() {
        if units == position {
            return Some(index);
        }
        units += character.len_utf16();
        if units > position {
            return None;
        }
    }
    (units == position).then_some(source.len())
}
