use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Deserialize)]
struct ModulePlanRequest {
    path: String,
    paths: BTreeMap<String, Executable>,
    modules: Vec<ModuleFile>,
}

#[derive(Deserialize, serde::Serialize)]
struct Executable {
    entry: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    grants: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    target: Option<String>,
}

#[derive(Deserialize)]
struct ModuleFile {
    sha256: String,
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
        .map(|item| (item.sha256.as_str(), item))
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
            grants: executable.grants.clone(),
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

#[derive(Deserialize)]
struct Import {
    kind: String,
    specifier: String,
    start: usize,
    end: usize,
}

pub fn link(text: &str) -> Result<String, String> {
    let request: Request = serde_json::from_str(text).map_err(|_| "INVALID_LINK_REQUEST")?;
    let mut result = String::new();
    let mut position = 0;
    for item in request.imports {
        if item.kind == "import-meta" {
            continue;
        }
        if item.kind != "static" && item.kind != "reexport-star" {
            return Err("DYNAMIC_DEPENDENCY".into());
        }
        if item.start < position || item.end < item.start {
            return Err("INVALID_IMPORT_RANGE".into());
        }
        let address = request
            .addresses
            .get(&item.specifier)
            .ok_or_else(|| format!("UNDECLARED_DEPENDENCY: {}", item.specifier))?;
        let start = byte_index(&request.source, item.start).ok_or("INVALID_IMPORT_RANGE")?;
        let end = byte_index(&request.source, item.end).ok_or("INVALID_IMPORT_RANGE")?;
        let previous = byte_index(&request.source, position).ok_or("INVALID_IMPORT_RANGE")?;
        result.push_str(&request.source[previous..start]);
        result.push_str(address);
        position = item.end;
        if end < start {
            return Err("INVALID_IMPORT_RANGE".into());
        }
    }
    let tail = byte_index(&request.source, position).ok_or("INVALID_IMPORT_RANGE")?;
    result.push_str(&request.source[tail..]);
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

#[cfg(test)]
mod module_plan_tests {
    use super::module_plan;

    #[test]
    fn plans_reachable_graph_and_omits_absent_optional_fields() {
        let request = r#"{"path":"/bin/app","paths":{"/bin/app":{"entry":"a"}},"modules":[{"sha256":"a","imports":["b"]},{"sha256":"b","imports":[]},{"sha256":"unused","imports":[]}]}"#;
        assert_eq!(
            module_plan(request).expect("plan module graph"),
            r#"{"executable":{"entry":"a"},"modules":["a","b"]}"#
        );
    }
}

#[cfg(test)]
mod tests {
    use super::link;

    #[test]
    fn links_utf16_ranges_without_corrupting_astral_text() {
        let request = r#"{"source":"😀import \"fs\";","imports":[{"kind":"static","specifier":"fs","start":10,"end":12}],"addresses":{"fs":"blob:fs"}}"#;
        assert_eq!(link(request).expect("link module"), "😀import \"blob:fs\";");
    }
}
