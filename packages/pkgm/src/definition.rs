use crate::validator::identifier;
use serde::{Deserialize, Serialize};
use wit_parser::UnresolvedPackageGroup;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Source {
    contract: String,
    wit: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Definition {
    pub name: String,
    pub version: String,
    pub description: String,
    pub methods: Vec<String>,
}

fn camel(name: &str) -> String {
    let mut parts = name.split('-');
    let first = parts.next().unwrap_or_default().to_string();
    parts.fold(first, |mut text, part| {
        let mut letters = part.chars();
        text.extend(letters.next().map(|letter| letter.to_ascii_uppercase()));
        text.push_str(letters.as_str());
        text
    })
}

impl Definition {
    pub fn parse(data: &str) -> Option<Self> {
        let Source { contract, wit } = serde_json::from_str(data).ok()?;
        let package = UnresolvedPackageGroup::parse(format!("{contract}.wit"), &wit)
            .ok()?
            .main;
        let version = package.name.version.as_ref()?;
        let name = package.name.name.clone();
        let description = package.docs.contents.as_deref()?.trim().to_string();
        let owned = package.name.namespace == "topsi" && version.major > 0;
        if !owned
            || !identifier(&name)
            || description.is_empty()
            || contract != format!("{name}@{}", version.major)
        {
            return None;
        }
        let methods = package
            .interfaces
            .iter()
            .filter(|(_, item)| item.name.as_deref() == Some("service"))
            .flat_map(|(_, item)| item.functions.keys().map(|method| camel(method)))
            .collect();
        Some(Self {
            name,
            version: format!("{}.{}", version.major, version.minor),
            description,
            methods,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::Definition;

    fn parse(contract: &str, wit: &str) -> Option<Definition> {
        Definition::parse(&serde_json::json!({ "contract": contract, "wit": wit }).to_string())
    }

    const WINDOW: &str = "/// Floating windows\npackage topsi:window@1.2.0;\n\
        interface manager { use topsi:core/types@1.0.0.{kind}; }\n\
        interface service { set-state: func(id: u32); %list: func(); }\n";

    #[test]
    fn reads_the_description_version_and_service_methods() {
        let Some(item) = parse("window@1", WINDOW) else {
            panic!("definition");
        };
        assert_eq!(item.description, "Floating windows");
        assert_eq!(item.version, "1.2");
        assert_eq!(
            item.methods,
            vec!["setState".to_string(), "list".to_string()]
        );
    }

    #[test]
    fn refuses_another_contract_or_no_description() {
        assert_eq!(parse("tty@1", WINDOW), None);
        assert_eq!(parse("window@1", "package topsi:window@1.0.0;"), None);
    }
}
