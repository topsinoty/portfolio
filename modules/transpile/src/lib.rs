pub mod meter;
pub mod module;

wit_bindgen::generate!({
    inline: "package os:transpile; world transpiler { export transpile: func(component: list<u8>) -> result<string, string>; }",
    world: "os:transpile/transpiler",
});

/// The host's facility for running a component image as one ES module.
struct Transpile;

impl Guest for Transpile {
    fn transpile(component: Vec<u8>) -> Result<String, String> {
        module::metered(&component)
    }
}

export!(Transpile);
