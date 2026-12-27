wit_bindgen::generate!({
    path: "../../os/share/contracts/wit",
    world: "os:contracts/contracts",
    generate_all,
    generate_unused_types: true,
    additional_derives: [PartialEq, Eq],
});

pub use os::types::types::{Error, Interrupted, Outcome, Reason, Rejected};

pub fn rejected(reason: Reason) -> Error {
    Error::Rejected(Rejected { reason })
}

pub fn interrupted(outcome: Outcome) -> Error {
    Error::Interrupted(Interrupted { outcome })
}
