use std::collections::VecDeque;

use os_kernel::{Bounds, Cause, Id, Limits, Outcome, Platform};

/// A trap the next dispatch returns: alias, operation and payload, where `$thread` names the trapping thread.
pub type Trap = (String, String, String);

#[derive(Default)]
pub struct Fake {
    pub clock: u64,
    pub domains: u64,
    pub interrupt_ticks: u64,
    /// Weakens the advertised bounds, to test that boot refuses them (P01).
    pub weaken: Option<fn(&mut Bounds)>,
    pub traps: VecDeque<Trap>,
    pub pending: Option<(Id, Id, Vec<u8>)>,
    pub answers: Vec<String>,
    pub accessed: Vec<(String, String)>,
}

impl Platform for Fake {
    fn probe(&mut self) -> Outcome<(Vec<Id>, Vec<Id>, Bounds)> {
        let limits = Limits {
            memory_bytes: 268_435_456,
            threads: 16,
            outstanding_calls: 64,
        };
        let mut bounds = Bounds {
            ticks_per_second: 1000,
            interrupt_ticks: self.interrupt_ticks.max(1),
            transition_ticks: 5000,
            max_payload_bytes: 50_331_648,
            limits,
        };
        if let Some(weaken) = self.weaken {
            weaken(&mut bounds);
        }
        Ok((
            vec!["browser-component".into()],
            vec![
                "os.presentation#Presentation".into(),
                "os.storage#Storage".into(),
            ],
            bounds,
        ))
    }
    fn prepare(&mut self, _: &str, _: &[u8]) -> Outcome<Id> {
        self.domains += 1;
        Ok(format!("domain-{}", self.domains))
    }
    fn dispatch(&mut self, _: &str, thread: &str, _: u64) -> Outcome<(Cause, Option<i32>)> {
        match self.traps.pop_front() {
            Some((alias, operation, payload)) => {
                self.pending = Some((
                    alias,
                    operation,
                    payload.replace("$thread", thread).into_bytes(),
                ));
                Ok((Cause::Trap, None))
            }
            None => Ok((Cause::Exit, Some(0))),
        }
    }
    fn receive(&mut self, _: &str, _: &str) -> Outcome<(Option<Id>, Option<Id>, Vec<u8>)> {
        Ok(self
            .pending
            .take()
            .map_or((None, None, Vec::new()), |(alias, operation, payload)| {
                (Some(alias), Some(operation), payload)
            }))
    }
    fn transfer(&mut self, _: &str, _: &str, entry: Option<&str>, payload: &[u8]) -> Outcome<()> {
        if entry.is_none() {
            self.answers
                .push(String::from_utf8_lossy(payload).into_owned());
        }
        Ok(())
    }
    fn interrupt(&mut self, _: &str) -> Outcome<()> {
        Ok(())
    }
    fn discard(&mut self, _: &str) -> Outcome<()> {
        Ok(())
    }
    fn now(&mut self) -> Outcome<u64> {
        self.clock += 1;
        Ok(self.clock)
    }
    fn access(&mut self, facility: &str, operation: &str, _: &[u8]) -> Outcome<Vec<u8>> {
        self.accessed
            .push((facility.to_owned(), operation.to_owned()));
        Ok(b"{\"ok\":{}}".to_vec())
    }
}
