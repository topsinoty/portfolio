#[cfg(test)]
mod transpile {
    use std::fs;
    use topsi_transpile::module::module;
    use wit_component::{ComponentEncoder, StringEncoding, dummy_module, embed_component_metadata};
    use wit_parser::{ManglingAndAbi, Resolve};

    const INTERFACES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../os/share/interfaces");
    const CLOCKS: &str =
        "package wasi:clocks@0.2.3;\ninterface wall-clock { now: func() -> u64; }\n";

    fn read(name: &str) -> String {
        fs::read_to_string(format!("{INTERFACES}/{name}")).unwrap()
    }

    fn build(app: &str) -> Vec<u8> {
        let mut resolve = Resolve::default();
        resolve.push_source("clocks.wit", CLOCKS).unwrap();
        resolve
            .push_source("core.wit", &read("core@1.wit"))
            .unwrap();
        let package = resolve.push_source("app.wit", app).unwrap();
        let world = resolve
            .select_world(&[package], Some("application"))
            .unwrap();
        let mut core = dummy_module(
            &resolve,
            world,
            ManglingAndAbi::Standard32,
            Default::default(),
        );
        embed_component_metadata(&mut core, &resolve, world, StringEncoding::UTF8, false).unwrap();
        ComponentEncoder::default()
            .module(&core)
            .unwrap()
            .validate(true)
            .encode()
            .unwrap()
    }

    #[test]
    fn transpiles_to_one_module() {
        let text = module(&build(&read("app@1.wit"))).unwrap();
        assert!(text.contains("const cores = {"));
        assert!(text.contains("export const { app } = root;"));
    }

    #[test]
    fn refuses_imports() {
        let app = read("app@1.wit").replace(
            "  export app;",
            "  import wasi:clocks/wall-clock@0.2.3;\n  export app;",
        );
        let refused = module(&build(&app)).unwrap_err();
        assert!(refused.starts_with("UNSUPPORTED_IMPORTS: wasi:clocks/wall-clock"));
    }
}
