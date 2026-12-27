use std::collections::{BTreeMap, VecDeque};

use os_contracts::os::types::types::{Contract, Limits, Right};
use os_kernel::{Caller, Capacity, Cause, Error, Id, Kernel, Outcome, Platform};

/// A scripted platform: each thread returns the causes queued for it, then EXIT 0.
#[derive(Default)]
pub struct Fake {
    pub domains: u64,
    pub discarded: Vec<Id>,
    pub script: BTreeMap<Id, VecDeque<(Cause, Option<i32>)>>,
    pub traps: BTreeMap<Id, VecDeque<(Id, Id, Vec<u8>)>>,
    pub transfers: Vec<(Id, Option<Id>, Vec<u8>)>,
    pub results: BTreeMap<Id, Vec<u8>>,
    pub dispatched: Vec<Id>,
    pub accessed: Vec<(Id, Id, Vec<u8>)>,
}

impl Platform for Fake {
    fn probe(&mut self) -> Outcome<(Vec<Id>, Vec<Id>, os_kernel::Bounds)> {
        let limits = os_kernel::Limits {
            memory_bytes: 1000,
            threads: 4,
            outstanding_calls: 4,
        };
        Ok((
            vec!["browser-component".into()],
            vec![],
            os_kernel::Bounds {
                ticks_per_second: 1000,
                interrupt_ticks: 50,
                transition_ticks: 5000,
                max_payload_bytes: 64,
                limits,
            },
        ))
    }
    fn prepare(&mut self, _: &str, _: &[u8]) -> Outcome<Id> {
        self.domains += 1;
        Ok(format!("domain-{}", self.domains))
    }
    fn dispatch(&mut self, _: &str, thread: &str, _: u64) -> Outcome<(Cause, Option<i32>)> {
        self.dispatched.push(thread.to_owned());
        Ok(self
            .script
            .get_mut(thread)
            .and_then(VecDeque::pop_front)
            .unwrap_or((Cause::Exit, Some(0))))
    }
    fn receive(&mut self, _: &str, thread: &str) -> Outcome<(Option<Id>, Option<Id>, Vec<u8>)> {
        if let Some((alias, operation, payload)) =
            self.traps.get_mut(thread).and_then(VecDeque::pop_front)
        {
            return Ok((Some(alias), Some(operation), payload));
        }
        Ok((
            None,
            None,
            self.results
                .get(thread)
                .cloned()
                .unwrap_or_else(|| b"{\"ok\":null}".to_vec()),
        ))
    }
    fn transfer(
        &mut self,
        _: &str,
        thread: &str,
        entry: Option<&str>,
        payload: &[u8],
    ) -> Outcome<()> {
        self.transfers.push((
            thread.to_owned(),
            entry.map(str::to_owned),
            payload.to_vec(),
        ));
        Ok(())
    }
    fn interrupt(&mut self, _: &str) -> Outcome<()> {
        Ok(())
    }
    fn discard(&mut self, domain: &str) -> Outcome<()> {
        self.discarded.push(domain.to_owned());
        Ok(())
    }
    fn now(&mut self) -> Outcome<u64> {
        Ok(0)
    }
    fn access(&mut self, facility: &str, operation: &str, payload: &[u8]) -> Outcome<Vec<u8>> {
        self.accessed
            .push((facility.to_owned(), operation.to_owned(), payload.to_vec()));
        Ok(b"{\"ok\":{}}".to_vec())
    }
}

pub fn limits() -> Limits {
    Limits {
        memory_bytes: 1000,
        threads: 3,
        outstanding_calls: 2,
    }
}

pub fn booted() -> Kernel {
    let capacity = Capacity {
        limits: limits(),
        memory_bytes: 1500,
        threads: 8,
        outstanding_calls: 8,
        leases: 16,
        control_threads: 1,
        queue: 2,
        max_payload_bytes: 64,
        budget: 50,
    };
    let mut kernel = Kernel::default();
    assert_eq!(
        kernel.initialize(&Caller::Controller, "e1", "policy", capacity),
        Ok(())
    );
    kernel
}

/// What every test process declares, so a test grants within declarations.
pub fn needs() -> [(Id, Id); 3] {
    [
        ("demo#Echo", "Say"),
        ("demo#Echo", "Shout"),
        ("demo#Screen", "Show"),
    ]
    .map(|(target, action)| (target.to_owned(), action.to_owned()))
}

pub fn spawn(kernel: &mut Kernel, platform: &mut Fake) -> Id {
    let staged = os_kernel::Staged {
        module: "module",
        profile: "browser-component",
        image: b"image",
        limits: limits(),
        needs: &needs(),
    };
    let epoch = kernel.epoch().unwrap_or_else(|_| std::process::abort());
    epoch
        .spawn(&Caller::Loader, &staged, platform)
        .unwrap_or_else(|_| std::process::abort())
}

pub fn reason(result: Result<impl std::fmt::Debug, Error>) -> String {
    match result {
        Err(Error::Rejected(rejected)) => format!("{:?}", rejected.reason)
            .rsplit("::")
            .next()
            .unwrap_or_default()
            .to_owned(),
        Err(Error::Interrupted(interrupted)) => format!("{:?}", interrupted.outcome)
            .rsplit("::")
            .next()
            .unwrap_or_default()
            .to_owned(),
        Ok(value) => format!("ok {value:?}"),
    }
}

/// A live epoch, for helpers that change it.
pub fn live(kernel: &mut Kernel) -> &mut os_kernel::Epoch {
    kernel.epoch().unwrap_or_else(|_| std::process::abort())
}

pub fn contract() -> Contract {
    Contract {
        service: "demo#Echo".into(),
        version: "1".into(),
        pin: "sha256:0".into(),
    }
}

/// A consumer linked to a provider as `echo` and granted Say, both resumed: consumer, provider, grant.
pub fn linked(kernel: &mut Kernel, platform: &mut Fake) -> (String, String, String) {
    let consumer = spawn(kernel, platform);
    let provider = spawn(kernel, platform);
    let right = Right {
        subject: consumer.clone(),
        target: "demo#Echo".into(),
        action: "Say".into(),
    };
    let grant = live(kernel)
        .grant(&Caller::Loader, right)
        .unwrap_or_default();
    assert_eq!(
        live(kernel).link(&Caller::Loader, &consumer, &provider, "echo", contract()),
        Ok(())
    );
    for process in [&consumer, &provider] {
        assert_eq!(live(kernel).resume(&Caller::Loader, process), Ok(()));
    }
    (consumer, provider, grant)
}
