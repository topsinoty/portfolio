use crate::compare::Compare;
use wit_parser::decoding::{DecodedWasm, decode};
use wit_parser::{InterfaceId, Resolve, UnresolvedPackageGroup, WorldItem};

pub fn interfaces(sources: &[(String, String)]) -> Result<Resolve, String> {
    let mut groups = sources
        .iter()
        .map(|(path, text)| {
            UnresolvedPackageGroup::parse(path, text).map_err(|(map, error)| error.render(&map))
        })
        .collect::<Result<Vec<_>, _>>()?;
    let mut resolve = Resolve::default();
    if groups.is_empty() {
        return Ok(resolve);
    }
    let main = groups.remove(0);
    match resolve.push_groups(main, groups) {
        Ok(_) => Ok(resolve),
        Err(error) => Err(error.render(&resolve.source_map)),
    }
}

fn stem(path: &str) -> &str {
    let file = path.rsplit('/').next().unwrap_or(path);
    file.strip_suffix(".wit").unwrap_or(file)
}

pub fn available(
    interfaces: &[(String, String)],
    brought: &[(String, String)],
    named: &[String],
) -> Result<Vec<(String, String)>, String> {
    let mut sources = interfaces.to_vec();
    for (name, text) in brought {
        match interfaces.iter().find(|(path, _)| stem(path) == name) {
            Some((_, known)) if known != text => {
                return Err(format!("INTERFACE_CONFLICT: {name}"));
            }
            Some(_) => {}
            None => sources.push((format!("{name}.wit"), text.clone())),
        }
    }
    if let Some(name) = named
        .iter()
        .find(|name| !sources.iter().any(|(path, _)| stem(path) == name.as_str()))
    {
        return Err(format!("MISSING_INTERFACE: {name}"));
    }
    Ok(sources)
}

fn compatible(version: Option<&semver::Version>) -> String {
    match version {
        Some(version) if version.major == 0 => format!("@0.{}", version.minor),
        Some(version) => format!("@{}", version.major),
        None => String::new(),
    }
}

pub fn names(resolve: &Resolve, id: InterfaceId) -> Option<(String, String)> {
    let interface = resolve.interfaces.get(id)?;
    let package = resolve.packages.get(interface.package?)?;
    let name = &package.name;
    let version = compatible(name.version.as_ref());
    let label = format!(
        "{}:{}/{}{version}",
        name.namespace,
        name.name,
        interface.name.as_deref()?
    );
    let granted = match name.namespace.as_str() {
        "topsi" => format!("{}{version}", name.name),
        namespace => format!("{namespace}-{}{version}", name.name),
    };
    Some((label, granted))
}

fn known(resolve: &Resolve, label: &str) -> Option<InterfaceId> {
    resolve
        .interfaces
        .iter()
        .map(|(id, _)| id)
        .find(|id| names(resolve, *id).is_some_and(|(found, _)| found == label))
}

fn provided(resolve: &Resolve, provides: &[String]) -> Vec<String> {
    let exported = resolve
        .worlds
        .iter()
        .flat_map(|(_, world)| world.exports.values());
    let ids = exported.filter_map(|item| match item {
        WorldItem::Interface { id, .. } => names(resolve, *id),
        _ => None,
    });
    ids.filter(|(_, granted)| provides.contains(granted))
        .map(|(label, _)| label)
        .collect()
}

pub fn check(
    bytes: &[u8],
    want: &Resolve,
    provides: &[String],
    granted: &[String],
) -> Result<(), String> {
    let (have, world) = match decode(bytes) {
        Ok(DecodedWasm::Component(resolve, world)) => (resolve, world),
        Ok(DecodedWasm::WitPackage(..)) => return Err("NOT_A_COMPONENT: a WIT package".into()),
        Err(error) => return Err(format!("NOT_A_COMPONENT: {error}")),
    };
    let world = have.worlds.get(world).ok_or("NOT_A_COMPONENT: no world")?;
    let compare = Compare { want, have: &have };
    let mut expected = provided(want, provides);
    for item in world.exports.values() {
        let WorldItem::Interface { id, .. } = item else {
            continue;
        };
        let (label, _) = names(&have, *id).ok_or("CONTRACT_MISMATCH: an unnamed export")?;
        let found = known(want, &label).filter(|_| expected.contains(&label));
        let want_id = found.ok_or_else(|| {
            format!("CONTRACT_MISMATCH: exports {label}, which it does not provide")
        })?;
        let (Some(want_interface), Some(have_interface)) =
            (want.interfaces.get(want_id), have.interfaces.get(*id))
        else {
            return Err(format!("CONTRACT_MISMATCH: {label}"));
        };
        compare
            .interface(&label, want_interface, have_interface, true)
            .map_err(|error| format!("CONTRACT_MISMATCH: {error}"))?;
        expected.retain(|item| *item != label);
    }
    if let Some(label) = expected.first() {
        return Err(format!("CONTRACT_MISMATCH: does not export {label}"));
    }
    for (key, item) in &world.imports {
        let id = match item {
            WorldItem::Interface { id, .. } => *id,
            WorldItem::Type { .. } => continue,
            WorldItem::Function(_) => {
                return Err(format!("UNDECLARED_IMPORTS: {}", have.name_world_key(key)));
            }
        };
        let (label, name) = names(&have, id).ok_or("UNDECLARED_IMPORTS: an unnamed import")?;
        let have_interface = have
            .interfaces
            .get(id)
            .ok_or("UNDECLARED_IMPORTS: an unnamed import")?;
        let typed = known(want, &label).and_then(|want_id| want.interfaces.get(want_id));
        if let Some(want_interface) = typed {
            compare
                .interface(&label, want_interface, have_interface, false)
                .map_err(|error| format!("CONTRACT_MISMATCH: {error}"))?;
        }
        let types_only = have_interface.functions.is_empty();
        if !types_only && !granted.contains(&name) {
            return Err(format!("UNDECLARED_IMPORTS: {label}, not declared"));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::available;

    fn pair(name: &str, text: &str) -> (String, String) {
        (name.into(), text.into())
    }

    #[test]
    fn brings_interfaces_and_refuses_missing_or_conflicting_ones() {
        let os = [pair(
            "/share/interfaces/app@1.wit",
            "package topsi:app@1.0.0;",
        )];
        let picker = [pair("picker@1", "package topsi:picker@1.0.0;")];
        let named = |names: &[&str]| {
            names
                .iter()
                .map(|name| (*name).to_string())
                .collect::<Vec<_>>()
        };
        let merged = available(&os, &picker, &named(&["app@1", "picker@1"])).unwrap();
        assert_eq!(merged.len(), 2);
        assert_eq!(
            available(&os, &[], &named(&["picker@1"])).unwrap_err(),
            "MISSING_INTERFACE: picker@1"
        );
        assert!(available(&merged, &picker, &named(&["picker@1"])).is_ok());
        let other = [pair("picker@1", "package topsi:picker@1.1.0;")];
        assert_eq!(
            available(&merged, &other, &[]).unwrap_err(),
            "INTERFACE_CONFLICT: picker@1"
        );
    }
}
