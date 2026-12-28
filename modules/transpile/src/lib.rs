pub mod meter;
pub mod module;

wit_bindgen::generate!({
    path: "build/wit",
    world: "module:transpile/transpile",
});

/// The host's facility for running a component image as one ES module.
struct Transpile;

impl Guest for Transpile {
    fn transpile(component: Vec<u8>) -> Result<String, String> {
        module::metered(&component)
    }
}

export!(Transpile);
