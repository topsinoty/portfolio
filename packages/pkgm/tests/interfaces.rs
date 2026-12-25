#[cfg(test)]
mod interfaces {
    use std::fs;
    use std::path::PathBuf;
    use topsi_pkgm::component::interfaces;
    use topsi_pkgm::definition::Definition;

    const INTERFACES: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../os/share/interfaces");

    fn files(extension: &str) -> Vec<PathBuf> {
        let mut paths: Vec<PathBuf> = fs::read_dir(INTERFACES)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .filter(|path| path.extension().is_some_and(|found| found == extension))
            .collect();
        paths.sort();
        paths
    }

    #[test]
    fn every_interface_resolves() {
        let sources: Vec<(String, String)> = files("wit")
            .iter()
            .map(|path| {
                (
                    path.display().to_string(),
                    fs::read_to_string(path).unwrap(),
                )
            })
            .collect();
        if let Err(error) = interfaces(&sources) {
            panic!("{error}");
        }
    }

    #[test]
    fn every_interface_has_a_definition() {
        for path in files("wit") {
            let contract = path.file_stem().unwrap().to_str().unwrap();
            let data = serde_json::json!({ "contract": contract, "wit": fs::read_to_string(&path).unwrap() });
            assert!(
                Definition::parse(&data.to_string()).is_some(),
                "{}",
                path.display()
            );
        }
    }
}
