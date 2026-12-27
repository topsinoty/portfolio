use os_contracts::Outcome as Ending;
use serde_json::{Value, json};

use crate::{Error, Outcome, Reason};

/// The modeled name of an enum case, as the payload spells it.
pub fn name(value: &impl std::fmt::Debug) -> String {
    format!("{value:?}")
        .rsplit("::")
        .next()
        .unwrap_or_default()
        .to_uppercase()
}

/// The encoded outcome of a failed call (profile, transport).
pub fn failure(error: &Error) -> Vec<u8> {
    let body = match error {
        Error::Rejected(rejected) => json!({ "rejected": { "reason": name(&rejected.reason) } }),
        Error::Interrupted(interrupted) => {
            json!({ "interrupted": { "outcome": name(&interrupted.outcome) } })
        }
    };
    json!({ "err": body }).to_string().into_bytes()
}

const REASONS: [Reason; 9] = [
    Reason::Invalid,
    Reason::Denied,
    Reason::Missing,
    Reason::Conflict,
    Reason::Unsupported,
    Reason::Exhausted,
    Reason::Busy,
    Reason::Closed,
    Reason::Timeout,
];
const ENDINGS: [Ending; 3] = [Ending::Failed, Ending::Unknown, Ending::Cancelled];

/// The output structure of an encoded outcome, or its failure. Anything else is INVALID.
pub fn decode(payload: &[u8]) -> Outcome<Value> {
    parse(payload).unwrap_or_else(|| Err(os_contracts::rejected(Reason::Invalid)))
}

/// Q05: an encoded outcome as the profile defines it, or nothing when the bytes are not one.
pub fn parse(payload: &[u8]) -> Option<Outcome<Value>> {
    let value: Value = serde_json::from_slice(payload).ok()?;
    if let Some(output) = value.get("ok") {
        return Some(Ok(output.clone()));
    }
    let text = |path: [&str; 3]| {
        value
            .pointer(&format!("/{}/{}/{}", path[0], path[1], path[2]))
            .and_then(Value::as_str)
            .map(str::to_owned)
    };
    if let Some(reason) = text(["err", "rejected", "reason"])
        .and_then(|found| REASONS.into_iter().find(|reason| name(reason) == found))
    {
        return Some(Err(os_contracts::rejected(reason)));
    }
    text(["err", "interrupted", "outcome"])
        .and_then(|found| ENDINGS.into_iter().find(|ending| name(ending) == found))
        .map(|ending| Err(os_contracts::interrupted(ending)))
}
