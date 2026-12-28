use std::error::Error;
use std::path::Path;

/// Embed each bundle the catalog trusts, byte for byte, beside its triple (S01).
fn main() -> Result<(), Box<dyn Error>> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../os/share/contracts");
    let catalog = root.join("catalog.json");
    println!("cargo::rerun-if-changed={}", catalog.display());
    let entries: Vec<serde_json::Value> = serde_json::from_slice(&std::fs::read(&catalog)?)?;
    let mut table = String::from("&[");
    for entry in &entries {
        let field = |key: &str| {
            entry
                .get(key)
                .and_then(serde_json::Value::as_str)
                .ok_or_else(|| format!("catalog entry without {key}"))
        };
        let name = field("interface")?
            .split('/')
            .nth(1)
            .ok_or("interface without a name")?;
        let bundle = root
            .join("bundles")
            .join(format!("{name}.json"))
            .canonicalize()?;
        println!("cargo::rerun-if-changed={}", bundle.display());
        table.push_str(&format!(
            "({:?}, {:?}, {:?}, include_bytes!({:?})),",
            field("service")?,
            field("version")?,
            field("pin")?,
            bundle
        ));
    }
    table.push(']');
    std::fs::write(
        Path::new(&std::env::var("OUT_DIR")?).join("releases.rs"),
        table,
    )?;
    Ok(())
}
