use std::io::{Error, ErrorKind, Result};

use os_loader::{pack, pin};
use toml::{Table, Value};

const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");

fn invalid(what: &str) -> Error {
    Error::new(ErrorKind::InvalidData, what.to_owned())
}

fn read_toml(path: &str) -> Result<Table> {
    std::fs::read_to_string(path)?
        .parse::<Table>()
        .map_err(Error::other)
}

/// A contract named as `service@version`, pinned from the catalog the OS ships.
fn contract(reference: &Value, catalog: &[serde_json::Value]) -> Result<(Table, String, Vec<u8>)> {
    let text = reference.as_str().ok_or_else(|| invalid("contract"))?;
    let (service, version) = text.rsplit_once('@').ok_or_else(|| invalid(text))?;
    let entry = catalog
        .iter()
        .find(|entry| entry["service"] == service && entry["version"] == version)
        .ok_or_else(|| invalid(text))?;
    let interface = entry["interface"].as_str().unwrap_or_default().to_owned();
    let file = interface
        .rsplit_once('/')
        .map(|(_, name)| name)
        .unwrap_or_default();
    let bundle = std::fs::read(format!("{ROOT}/os/share/contracts/bundles/{file}.json"))?;
    let mut table = Table::new();
    table.insert("service".into(), service.into());
    table.insert("version".into(), version.into());
    table.insert("pin".into(), pin(&bundle).into());
    Ok((table, interface, bundle))
}

fn main() -> Result<()> {
    let mut paths = std::env::args().skip(1);
    let (Some(component), Some(source), Some(output)) = (paths.next(), paths.next(), paths.next())
    else {
        return Err(ErrorKind::InvalidInput.into());
    };
    let image = std::fs::read(component)?;
    let mut manifest = read_toml(&source)?;
    let profile = read_toml(&format!("{ROOT}/os/etc/profile.toml"))?;
    let catalog: Vec<serde_json::Value> = serde_json::from_str(&std::fs::read_to_string(
        format!("{ROOT}/os/share/contracts/catalog.json"),
    )?)?;
    let list = |key: &str| {
        manifest
            .get(key)
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    };
    let mut bundles = Vec::new();
    let mut imports = Vec::new();
    let required = list("imports")
        .into_iter()
        .map(|reference| (reference, false));
    let optional = list("optional")
        .into_iter()
        .map(|reference| (reference, true));
    for (reference, optional) in required.chain(optional) {
        let (table, interface, bundle) = contract(&reference, &catalog)?;
        let mut import = Table::new();
        import.insert("alias".into(), interface.into());
        import.insert("optional".into(), optional.into());
        import.insert("contract".into(), table.into());
        imports.push(Value::Table(import));
        bundles.push(bundle);
    }
    let mut exports = Vec::new();
    for reference in list("exports") {
        let (table, _, bundle) = contract(&reference, &catalog)?;
        exports.push(Value::Table(table));
        bundles.push(bundle);
    }
    manifest.insert(
        "profile".into(),
        profile
            .get("id")
            .cloned()
            .ok_or_else(|| invalid("profile"))?,
    );
    manifest.insert("image-pin".into(), pin(&image).into());
    manifest.remove("optional");
    manifest.insert("imports".into(), imports.into());
    manifest.insert("exports".into(), exports.into());
    let text = toml::to_string(&manifest).map_err(Error::other)?;
    std::fs::write(&output, pack(&image, text.as_bytes(), &bundles))?;
    std::fs::write(
        std::path::Path::new(&output).with_extension("id"),
        pin(text.as_bytes()),
    )
}
