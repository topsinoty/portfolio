pub mod decide;

use std::cell::RefCell;
use std::collections::BTreeMap;

use os_contracts::os::types::types::{Error, Id, Right};

wit_bindgen::generate!({
    inline: "package os:authorization-service; world service { import os:kernel/kernel@0.4.1; import os:process/process@0.4.1; export os:authorization/authorization@0.4.0; }",
    path: "../../os/share/contracts/wit",
    world: "os:authorization-service/service",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use exports::os::authorization::authorization::RequestOutput;
use os::kernel::kernel;
use os::process::process::origin;

const RULES: &str = include_str!("../rules.toml");

thread_local! {
    static ISSUED: RefCell<BTreeMap<Id, Id>> = const { RefCell::new(BTreeMap::new()) };
}

struct Authorization;

impl exports::os::authorization::authorization::Guest for Authorization {
    /// A denial leaves no grant. An approval is a grant only once the kernel has made it.
    fn request(right: Right) -> Result<RequestOutput, Error> {
        let caller = origin()?.process;
        if !decide::admit(&decide::rules(RULES)?, &caller, &right)? {
            return Ok(RequestOutput {
                allowed: false,
                grant: None,
            });
        }
        let grant = kernel::grant(&right)?;
        ISSUED.with_borrow_mut(|issued| issued.insert(grant.clone(), caller));
        Ok(RequestOutput {
            allowed: true,
            grant: Some(grant),
        })
    }

    fn withdraw(grant: Id) -> Result<(), Error> {
        let caller = origin()?.process;
        ISSUED.with_borrow(|issued| decide::withdrawable(issued, &caller, &grant))?;
        kernel::revoke(&grant)?;
        ISSUED.with_borrow_mut(|issued| issued.remove(&grant));
        Ok(())
    }
}

export!(Authorization);
