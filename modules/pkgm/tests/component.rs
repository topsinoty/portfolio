#[cfg(test)]
mod component {
    use std::fs;
    use topsi_pkgm::component::{check, interfaces};
    use wit_component::{ComponentEncoder, StringEncoding, dummy_module, embed_component_metadata};
    use wit_parser::{ManglingAndAbi, Resolve};

    const INTERFACES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../os/share/interfaces");
    const CLOCKS: &str = "package wasi:clocks@0.2.3;\ninterface wall-clock { now: func() -> u64; }\n\
        interface types { type instant = u64; }\n";

    fn read(name: &str) -> String {
        fs::read_to_string(format!("{INTERFACES}/{name}")).unwrap()
    }

    fn want() -> Resolve {
        let sources = ["core@1.wit", "app@1.wit"].map(|name| (name.to_string(), read(name)));
        interfaces(&sources).unwrap()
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
        let mut module = dummy_module(
            &resolve,
            world,
            ManglingAndAbi::Standard32,
            Default::default(),
        );
        embed_component_metadata(&mut module, &resolve, world, StringEncoding::UTF8, false)
            .unwrap();
        ComponentEncoder::default()
            .module(&module)
            .unwrap()
            .validate(true)
            .encode()
            .unwrap()
    }

    fn app(from: &str, to: &str) -> Vec<u8> {
        let text = read("app@1.wit");
        assert!(text.contains(from));
        build(&text.replace(from, to))
    }

    fn clock() -> Vec<u8> {
        app(
            "  export app;",
            "  import wasi:clocks/wall-clock@0.2.3;\n  export app;",
        )
    }

    #[test]
    fn accepts_a_match_with_its_types_only_import() {
        assert_eq!(check(&app("", ""), &want(), &["app@1".into()], &[]), Ok(()));
    }

    #[test]
    fn names_the_field_that_differs() {
        let changed = app("cwd: string }", "cwd: u32 }");
        let error = check(&changed, &want(), &["app@1".into()], &[]).unwrap_err();
        assert!(
            error.contains("init.cwd is string in the interface, u32 in the package"),
            "{error}"
        );
    }

    #[test]
    fn refuses_a_missing_case_and_an_unprovided_interface() {
        let changed = app("    stop,\n", "");
        assert!(
            check(&changed, &want(), &["app@1".into()], &[])
                .unwrap_err()
                .contains("message")
        );
        let error = check(&app("", ""), &want(), &["window@1".into()], &[]).unwrap_err();
        assert!(error.contains("which it does not provide"), "{error}");
    }

    #[test]
    fn ignores_world_functions_and_imports_that_carry_only_types() {
        let extra = app(
            "  export app;",
            "  import wasi:clocks/types@0.2.3;\n  export init: func();\n  export app;",
        );
        assert_eq!(check(&extra, &want(), &["app@1".into()], &[]), Ok(()));
    }

    #[test]
    fn refuses_an_undeclared_import() {
        let error = check(&clock(), &want(), &["app@1".into()], &[]).unwrap_err();
        assert_eq!(
            error,
            "UNDECLARED_IMPORTS: wasi:clocks/wall-clock@0.2, not declared"
        );
    }

    #[test]
    fn accepts_a_granted_import() {
        let granted = ["wasi-clocks@0.2".into()];
        assert_eq!(
            check(&clock(), &want(), &["app@1".into()], &granted),
            Ok(())
        );
    }

    #[test]
    fn refuses_bytes_that_are_not_a_component() {
        assert!(
            check(b"\0asm", &want(), &[], &[])
                .unwrap_err()
                .starts_with("NOT_A_COMPONENT")
        );
    }
}
