use crate::meter;
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use js_component_bindgen::{
    AsyncMode, InstantiationMode, TranspileConfig, TranspileOpts, transpile_with_config,
};
use std::collections::BTreeMap;

const NAME: &str = "component";
const COMPILE: &str =
    "const compile = (path) => WebAssembly.compile(Uint8Array.fromBase64(cores[path]));";

/// The ES module of a system component, run as built.
pub fn module(component: &[u8]) -> Result<String, String> {
    glue(
        component,
        |core| Ok(core.to_vec()),
        "export const start = (imports) => instantiate(compile, imports);".into(),
    )
}

/// The ES module of an image, each core module metered, with a start that takes the yield function (profile, interruption).
pub fn metered(component: &[u8]) -> Result<String, String> {
    let link = format!(
        "(core, linked) => WebAssembly.instantiate(core, {{ ...linked, \"{}\": {{ {}: new WebAssembly.Suspending(pause) }} }})",
        meter::MODULE,
        meter::NAME
    );
    glue(
        component,
        meter::meter,
        format!("export const start = (imports, pause) => instantiate(compile, imports, {link});"),
    )
}

fn glue(
    component: &[u8],
    rewrite: fn(&[u8]) -> Result<Vec<u8>, String>,
    start: String,
) -> Result<String, String> {
    let options = TranspileOpts {
        name: NAME.into(),
        instantiation_mode: Some(InstantiationMode::Async),
        no_typescript: true,
        nodejs_compat_disabled: true,
        async_mode: Some(AsyncMode::JavaScriptPromiseIntegration {
            imports: vec!["*".into()],
            exports: vec!["*".into()],
        }),
        ..Default::default()
    };
    let config = TranspileConfig::builder()
        .perf_sync_fast_path(true)
        .opts(options)
        .build();
    let generated =
        transpile_with_config(component, config).map_err(|error| format!("{error:#}"))?;

    let glue = generated
        .files
        .iter()
        .find(|(path, _)| *path == format!("{NAME}.js"))
        .ok_or("MISSING_BINDINGS")?;
    let source = String::from_utf8(glue.1.clone()).map_err(|error| error.to_string())?;

    let cores = generated
        .files
        .iter()
        .filter(|(path, _)| path.ends_with(".wasm"))
        .map(|(path, bytes)| Ok((path.as_str(), STANDARD.encode(rewrite(bytes)?))))
        .collect::<Result<BTreeMap<&str, String>, String>>()?;
    let cores = serde_json::to_string(&cores).map_err(|error| error.to_string())?;

    Ok([
        source,
        format!("const cores = {cores};"),
        COMPILE.into(),
        start,
        String::new(),
    ]
    .join("\n"))
}
