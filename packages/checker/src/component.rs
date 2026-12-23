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
    for (key, item) in &world.exports {
        let WorldItem::Interface { id, .. } = item else {
            return Err(format!(
                "CONTRACT_MISMATCH: exports {} outside an interface",
                have.name_world_key(key)
            ));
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
        let types_only = typed.is_some() && have_interface.functions.is_empty();
        if !types_only && !granted.contains(&name) {
            return Err(format!("UNDECLARED_IMPORTS: {label}, not declared"));
        }
    }
    Ok(())
}
