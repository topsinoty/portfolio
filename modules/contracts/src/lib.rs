wit_bindgen::generate!({
    path: "../../os/share/contracts/wit",
    world: "os:contracts/contracts",
    generate_all,
    generate_unused_types: true,
    additional_derives: [PartialEq, Eq, serde::Serialize, serde::Deserialize],
});

use std::collections::BTreeSet;

pub use os::types::types::{Error, Id, Interrupted, Outcome, Reason, Rejected, Terminal, Window};

/// P02: the last tick a deadline may name (profile, clock overflow). A later one is INVALID before anything waits.
pub const LAST_TICK: u64 = 1 << 53;

/// The modeled name of an enum case, as the payload spells it.
pub fn name(value: &impl std::fmt::Debug) -> String {
    format!("{value:?}")
        .rsplit("::")
        .next()
        .unwrap_or_default()
        .to_uppercase()
}

pub fn rejected(reason: Reason) -> Error {
    Error::Rejected(Rejected { reason })
}

pub fn interrupted(outcome: Outcome) -> Error {
    Error::Interrupted(Interrupted { outcome })
}

/// S12, D03: a view is whole when window keys are unique, each terminal belongs to its own window, and focus names a window.
pub fn complete(
    windows: &[Window],
    terminals: &[Terminal],
    focused: Option<&Id>,
) -> Result<(), Error> {
    let keys: BTreeSet<&Id> = windows.iter().map(|window| &window.key).collect();
    let owners: BTreeSet<&Id> = terminals
        .iter()
        .map(|terminal| &terminal.window_key)
        .collect();
    let whole = keys.len() == windows.len()
        && owners.len() == terminals.len()
        && owners.iter().all(|owner| keys.contains(owner))
        && focused.is_none_or(|key| keys.contains(key));
    if whole {
        Ok(())
    } else {
        Err(rejected(Reason::Invalid))
    }
}
