#[cfg(test)]
mod interfaces {
    use std::fs;
    use std::path::{Path, PathBuf};
    use wit_parser::{Resolve, UnresolvedPackageGroup};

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

    fn parse(path: &Path) -> UnresolvedPackageGroup {
        UnresolvedPackageGroup::parse(path, &fs::read_to_string(path).unwrap())
            .unwrap_or_else(|(map, error)| panic!("{}", error.render(&map)))
    }

    #[test]
    fn every_interface_resolves() {
        for main in files("wit") {
            let deps = files("wit")
                .iter()
                .filter(|dep| **dep != main)
                .map(|dep| parse(dep))
                .collect();
            let mut resolve = Resolve::default();
            if let Err(error) = resolve.push_groups(parse(&main), deps) {
                panic!("{}: {}", main.display(), error.render(&resolve.source_map));
            }
        }
    }

    #[test]
    fn wit_and_toml_agree() {
        for path in files("toml") {
            let definition: toml::Table = fs::read_to_string(&path).unwrap().parse().unwrap();
            let exports = definition["exports"].as_array().unwrap();
            let wit = path.with_extension("wit");
            assert_eq!(
                wit.exists(),
                !exports.is_empty(),
                "{}: a WIT exactly when it exports",
                path.display()
            );
            if !wit.exists() {
                continue;
            }
            let name = parse(&wit).main.name;
            let version = name.version.unwrap();
            assert_eq!(name.namespace, "topsi", "{}", wit.display());
            assert_eq!(
                name.name,
                definition["name"].as_str().unwrap(),
                "{}",
                wit.display()
            );
            assert_eq!(
                format!("{}.{}", version.major, version.minor),
                definition["version"].as_str().unwrap(),
                "{}",
                wit.display()
            );
        }
    }
}
