use serde::Deserialize;
use std::collections::BTreeMap;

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
mod tests {
    use super::link;

    #[test]
    fn links_utf16_ranges_without_corrupting_astral_text() {
        let request = r#"{"source":"😀import \"fs\";","imports":[{"kind":"static","specifier":"fs","start":10,"end":12}],"addresses":{"fs":"blob:fs"}}"#;
        assert_eq!(link(request).expect("link module"), "😀import \"blob:fs\";");
    }
}
