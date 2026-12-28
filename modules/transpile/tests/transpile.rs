use os_transpile::module::{metered, module};
use wit_component::{ComponentEncoder, StringEncoding, dummy_module, embed_component_metadata};
use wit_parser::{ManglingAndAbi, Resolve};

const WORLD: &str = "package demo:app@1.0.0;\ninterface clock { now: func() -> u64; }\nworld app { import clock; export run: func() -> u64; }\n";

fn component() -> Option<Vec<u8>> {
    let mut resolve = Resolve::default();
    let package = resolve.push_source("app.wit", WORLD).ok()?;
    let world = resolve.select_world(&[package], Some("app")).ok()?;
    let mut core = dummy_module(
        &resolve,
        world,
        ManglingAndAbi::Standard32,
        Default::default(),
    );
    embed_component_metadata(&mut core, &resolve, world, StringEncoding::UTF8, false).ok()?;
    ComponentEncoder::default()
        .module(&core)
        .ok()?
        .validate(true)
        .encode()
        .ok()
}

#[test]
fn imports_and_exports_suspend_through_one_start() {
    let text = component()
        .map(|bytes| module(&bytes))
        .and_then(Result::ok)
        .unwrap_or_default();
    assert!(text.contains("export const start = (imports) =>"));
    assert!(text.contains("WebAssembly.Suspending"));
    assert!(text.contains("WebAssembly.promising"));
}

#[test]
fn p05_an_image_starts_with_the_yield_function_its_cores_import() {
    let text = component()
        .map(|bytes| metered(&bytes))
        .and_then(Result::ok)
        .unwrap_or_default();
    assert!(text.contains("export const start = (imports, pause) =>"));
    assert!(text.contains("\"[os]\": { yield: new WebAssembly.Suspending(pause) }"));
}
