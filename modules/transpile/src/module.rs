use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use js_component_bindgen::{
    InstantiationMode, TranspileConfig, TranspileOpts, transpile_with_config,
};
use std::collections::BTreeMap;

const NAME: &str = "component";

pub fn module(component: &[u8]) -> Result<String, String> {
    let options = TranspileOpts {
        name: NAME.into(),
        instantiation_mode: Some(InstantiationMode::Async),
        no_typescript: true,
        nodejs_compat_disabled: true,
        ..Default::default()
    };
    let config = TranspileConfig::builder()
        .perf_sync_fast_path(true)
        .opts(options)
        .build();
    let generated =
        transpile_with_config(component, config).map_err(|error| format!("{error:#}"))?;

    if !generated.imports.is_empty() {
        return Err(format!(
            "UNSUPPORTED_IMPORTS: {}",
            generated.imports.join(", ")
        ));
    }

    let glue = generated
        .files
        .iter()
        .find(|(path, _)| *path == format!("{NAME}.js"))
        .ok_or("MISSING_BINDINGS")?;
    let source = String::from_utf8(glue.1.clone()).map_err(|error| error.to_string())?;

    let cores: BTreeMap<&str, String> = generated
        .files
        .iter()
        .filter(|(path, _)| path.ends_with(".wasm"))
        .map(|(path, bytes)| (path.as_str(), STANDARD.encode(bytes)))
        .collect();
    let cores = serde_json::to_string(&cores).map_err(|error| error.to_string())?;

    let names: Vec<&str> = generated
        .exports
        .iter()
        .map(|(name, _)| name.as_str())
        .filter(|name| !name.contains(':'))
        .collect();

    Ok([
        source,
        format!("const cores = {cores};"),
        "const root = await instantiate((path) => WebAssembly.compile(Uint8Array.fromBase64(cores[path])), {});".into(),
        format!("export const {{ {} }} = root;", names.join(", ")),
        String::new(),
    ]
    .join("\n"))
}
