mod authority;
mod epoch;
mod invocation;
mod invoke;
mod leases;
mod outcome;
mod process;
mod route;
mod schedule;

pub use epoch::{Call, Capacity, Epoch};
pub use invoke::{CONTROLLER, Request};
pub use os_contracts::os::types::types::{
    Bounds, Cause, Contract, End, Error, Id, Limits, Reason, Right, State,
};
pub use outcome::{decode, failure, name};
pub use process::Staged;
pub use route::{Delivery, LOCAL, PLATFORM, local, served};
pub use schedule::Turn;

pub type Outcome<T> = Result<T, Error>;

/// Who a call comes from, as the execution boundary authenticated it (I02).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Caller {
    Controller,
    Loader,
    Process(Id),
}

/// The platform mechanisms the kernel drives (os.platform#Platform).
pub trait Platform {
    fn probe(&mut self) -> Outcome<(Vec<Id>, Vec<Id>, Bounds)>;
    fn prepare(&mut self, profile: &str, image: &[u8]) -> Outcome<Id>;
    fn dispatch(
        &mut self,
        domain: &str,
        thread: &str,
        budget: u64,
    ) -> Outcome<(Cause, Option<i32>)>;
    fn receive(&mut self, domain: &str, thread: &str)
    -> Outcome<(Option<Id>, Option<Id>, Vec<u8>)>;
    fn transfer(
        &mut self,
        domain: &str,
        thread: &str,
        entry: Option<&str>,
        payload: &[u8],
    ) -> Outcome<()>;
    fn interrupt(&mut self, domain: &str) -> Outcome<()>;
    fn discard(&mut self, domain: &str) -> Outcome<()>;
    fn now(&mut self) -> Outcome<u64>;
    /// One facility operation on behalf of the process linked to it. The result is an encoded outcome.
    fn access(&mut self, facility: &str, operation: &str, payload: &[u8]) -> Outcome<Vec<u8>>;
}

pub fn reject<T>(reason: Reason) -> Outcome<T> {
    Err(os_contracts::rejected(reason))
}

/// The kernel: at most one live epoch at a time.
#[derive(Default)]
pub struct Kernel {
    epoch: Option<Epoch>,
}

impl Kernel {
    pub fn initialize(
        &mut self,
        caller: &Caller,
        epoch: &str,
        policy: &str,
        capacity: Capacity,
    ) -> Outcome<()> {
        if *caller != Caller::Controller {
            return reject(Reason::Denied);
        }
        if self.epoch.is_some() {
            return reject(Reason::Conflict);
        }
        self.epoch = Some(Epoch::new(epoch, policy, capacity));
        Ok(())
    }

    pub fn halt(
        &mut self,
        caller: &Caller,
        epoch: &str,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        if *caller != Caller::Controller {
            return reject(Reason::Denied);
        }
        match self.epoch.take() {
            Some(live) if live.id == epoch => live.reclaim(platform),
            other => {
                self.epoch = other;
                reject(Reason::Closed)
            }
        }
    }

    pub fn epoch(&mut self) -> Outcome<&mut Epoch> {
        self.epoch
            .as_mut()
            .map_or_else(|| reject(Reason::Closed), Ok)
    }
}
