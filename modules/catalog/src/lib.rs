use os_contracts::os::types::types::{Contract, Error};
use os_contracts::{Reason, rejected};

wit_bindgen::generate!({
    inline: "package os:catalog-service; world service { export os:catalog/catalog@0.4.0; }",
    path: "../../os/share/contracts/wit",
    world: "os:catalog-service/service",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

/// Service, version, pin and the exact bundle bytes of each release in the trusted catalog, built in by build.rs.
const RELEASES: &[(&str, &str, &str, &[u8])] = include!(concat!(env!("OUT_DIR"), "/releases.rs"));

/// S01: the visible releases are the ones the deployment trusts (C04), each with the bytes its pin names.
pub fn releases() -> Vec<(Contract, &'static [u8])> {
    RELEASES
        .iter()
        .map(|(service, version, pin, bytes)| {
            let contract = Contract {
                service: (*service).to_owned(),
                version: (*version).to_owned(),
                pin: (*pin).to_owned(),
            };
            (contract, *bytes)
        })
        .collect()
}

fn triple(contract: &Contract) -> (&str, &str, &str) {
    (&contract.service, &contract.version, &contract.pin)
}

/// S01: every visible triple in lexical service, version and pin order.
pub fn list(releases: &[(Contract, &[u8])]) -> Vec<Contract> {
    let mut contracts: Vec<Contract> = releases
        .iter()
        .map(|(contract, _)| contract.clone())
        .collect();
    contracts.sort_by(|left, right| triple(left).cmp(&triple(right)));
    contracts
}

/// S01: the admitted bytes of exactly this triple, whether or not anything provides it.
pub fn get(releases: &[(Contract, &[u8])], contract: &Contract) -> Result<Vec<u8>, Error> {
    let (service, version, pin) = triple(contract);
    if service.is_empty() || version.is_empty() || pin.is_empty() {
        return Err(rejected(Reason::Invalid));
    }
    releases
        .iter()
        .find(|(release, _)| triple(release) == triple(contract))
        .map(|(_, bytes)| bytes.to_vec())
        .ok_or_else(|| rejected(Reason::Missing))
}

struct Catalog;

impl exports::os::catalog::catalog::Guest for Catalog {
    fn list() -> Result<Vec<Contract>, Error> {
        Ok(list(&releases()))
    }

    fn get(contract: Contract) -> Result<Vec<u8>, Error> {
        get(&releases(), &contract)
    }
}

export!(Catalog);
