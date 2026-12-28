use std::cell::RefCell;

use os_contracts::os::types::types::{Bounds, Cause, Error, Id, Plan};
use os_kernel::{Outcome, Platform, Reason, reject};

use crate::Controller;
use crate::config::{CATALOG, POLICY, PROFILE};

wit_bindgen::generate!({
    inline: "package os:image; world image { import os:platform/platform@0.4.1; export os:boot/boot@0.4.1; export os:kernel/kernel@0.4.1; }",
    path: "../../os/share/contracts/wit",
    world: "os:image/image",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use os::platform::platform as host;

/// The platform as the image imports it.
struct Host;

impl Platform for Host {
    fn probe(&mut self) -> Outcome<(Vec<Id>, Vec<Id>, Bounds)> {
        host::probe().map(|found| (found.profiles, found.facilities, found.bounds))
    }
    fn prepare(&mut self, profile: &str, image: &[u8]) -> Outcome<Id> {
        host::prepare(image, profile)
    }
    fn dispatch(
        &mut self,
        domain: &str,
        thread: &str,
        budget: u64,
    ) -> Outcome<(Cause, Option<i32>)> {
        host::dispatch(budget, domain, thread).map(|found| (found.cause, found.exit_code))
    }
    fn receive(
        &mut self,
        domain: &str,
        thread: &str,
    ) -> Outcome<(Option<Id>, Option<Id>, Vec<u8>)> {
        host::receive(domain, thread).map(|found| (found.alias, found.operation, found.payload))
    }
    fn transfer(
        &mut self,
        domain: &str,
        thread: &str,
        entry: Option<&str>,
        payload: &[u8],
    ) -> Outcome<()> {
        host::transfer(domain, entry, payload, thread)
    }
    fn interrupt(&mut self, domain: &str) -> Outcome<()> {
        host::interrupt(domain)
    }
    fn discard(&mut self, domain: &str) -> Outcome<()> {
        host::discard(domain)
    }
    fn now(&mut self) -> Outcome<u64> {
        host::now()
    }
    fn access(&mut self, facility: &str, operation: &str, payload: &[u8]) -> Outcome<Vec<u8>> {
        host::access(facility, operation, payload)
    }
}

thread_local! {
    static CONTROLLER: RefCell<Option<Controller>> = const { RefCell::new(None) };
}

/// A call that arrives while another is suspended in the platform is refused with BUSY, never nested.
fn with<T>(act: impl FnOnce(&mut Controller) -> Outcome<T>) -> Outcome<T> {
    CONTROLLER.with(|cell| {
        let Ok(mut slot) = cell.try_borrow_mut() else {
            return reject(Reason::Busy);
        };
        if slot.is_none() {
            *slot = Some(Controller::new(PROFILE, POLICY, CATALOG)?);
        }
        slot.as_mut()
            .map_or_else(|| reject(Reason::Unsupported), act)
    })
}

struct Image;

impl exports::os::boot::boot::Guest for Image {
    fn start(plan: Plan) -> Result<Id, Error> {
        with(|controller| controller.start(&plan, &mut Host))
    }
    fn shutdown(epoch: Id) -> Result<(), Error> {
        with(|controller| controller.shutdown(&epoch, &mut Host))
    }
    fn deliver(input: Vec<u8>, operation: Id) -> Result<Vec<u8>, Error> {
        with(|controller| controller.deliver(&operation, &input, &mut Host))
    }
}

/// Only Run belongs to the platform. Every other kernel operation is the controller's or the loader's, never the host's.
impl exports::os::kernel::kernel::Guest for Image {
    fn run(budget: u64) -> Result<bool, Error> {
        with(|controller| {
            if controller.investigate(&mut Host).is_err() {
                controller.missed += 1;
            }
            controller.report(&mut Host);
            controller.run(budget, &mut Host)
        })
    }
    fn initialize(_: Id, _: Id) -> Result<(), Error> {
        reject(Reason::Denied)
    }
    fn grant(_: os_contracts::os::types::types::Right) -> Result<Id, Error> {
        reject(Reason::Denied)
    }
    fn halt(_: Id) -> Result<(), Error> {
        reject(Reason::Denied)
    }
    fn link(_: Id, _: Id, _: os_contracts::os::types::types::Contract, _: Id) -> Result<(), Error> {
        reject(Reason::Denied)
    }
    fn release(_: Id) -> Result<(), Error> {
        reject(Reason::Denied)
    }
    fn reserve(_: u64, _: Id, _: Id) -> Result<Id, Error> {
        reject(Reason::Denied)
    }
    fn revoke(_: Id) -> Result<(), Error> {
        reject(Reason::Denied)
    }
    fn unlink(_: Id, _: Id) -> Result<(), Error> {
        reject(Reason::Denied)
    }
}

export!(Image);
