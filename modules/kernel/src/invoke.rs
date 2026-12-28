use crate::epoch::Call;
use crate::outcome::failure;
use crate::{Caller, Epoch, Id, Outcome, Platform, Reason, reject};

/// One operation of a contract with its encoded input.
pub struct Request<'a> {
    pub service: &'a str,
    pub operation: &'a str,
    pub payload: &'a [u8],
}

/// The consumer named on a call the boot controller makes.
pub const CONTROLLER: &str = "controller";

impl Epoch {
    /// Start a handler thread at the operation shape ID and record the call it serves.
    pub fn deliver(
        &mut self,
        consumer: &str,
        caller_thread: &str,
        provider: &str,
        request: &Request,
        platform: &mut dyn Platform,
    ) -> Outcome<Id> {
        let entry = format!(
            "{}#{}",
            request.service.split('#').next().unwrap_or_default(),
            request.operation
        );
        let handler = if self.isolated(provider, request.service) {
            None
        } else {
            Some(self.fork_thread(&Caller::Loader, provider, &entry, request.payload, platform)?)
        };
        let call = self.fresh("call");
        match handler
            .as_ref()
            .and_then(|thread| self.threads.get_mut(thread))
        {
            Some(found) => found.call = Some(call.clone()),
            None => {
                self.unbound
                    .insert(call.clone(), (entry, request.payload.to_vec()));
            }
        }
        let tick = platform.now()?;
        let record = Call {
            consumer: consumer.to_owned(),
            caller_thread: caller_thread.to_owned(),
            provider: provider.to_owned(),
            handler,
            delivered: false,
            tick,
        };
        self.calls.insert(call.clone(), record);
        self.settle();
        Ok(call)
    }

    /// The boot controller calls a provider directly. Its outcome is kept until the controller takes it.
    pub fn invoke(
        &mut self,
        caller: &Caller,
        provider: &str,
        request: &Request,
        platform: &mut dyn Platform,
    ) -> Outcome<Id> {
        if !matches!(caller, Caller::Controller) {
            return reject(Reason::Denied);
        }
        if request.payload.len() as u64 > self.capacity.max_payload_bytes {
            return reject(Reason::Exhausted);
        }
        self.deliver(CONTROLLER, "", provider, request, platform)
    }

    /// Q04, F08: the controller's deadline passed. An admitted call not yet delivered never runs and is CANCELLED. A
    /// delivered one may have had effects, so it is UNKNOWN. Either way a late outcome reaches no later attempt.
    pub fn abandon(&mut self, call: &str) -> crate::Error {
        self.results.remove(call);
        self.unbound.remove(call);
        let Some(record) = self.calls.remove(call) else {
            return os_contracts::rejected(Reason::Timeout);
        };
        if record.delivered {
            return os_contracts::interrupted(os_contracts::Outcome::Unknown);
        }
        if let Some(handler) = record
            .handler
            .and_then(|thread| self.threads.get_mut(&thread))
        {
            handler.state = crate::State::Terminated;
        }
        self.settle();
        os_contracts::interrupted(os_contracts::Outcome::Cancelled)
    }

    pub fn take(&mut self, call: &str) -> Option<Vec<u8>> {
        self.results.remove(call)
    }

    /// Give a finished or failed call's outcome to whoever made it.
    pub fn reply(
        &mut self,
        call: &str,
        record: &Call,
        payload: &[u8],
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        if record.consumer == CONTROLLER {
            self.results.insert(call.to_owned(), payload.to_vec());
            return Ok(());
        }
        self.answer(&record.caller_thread, payload, platform)
    }

    pub fn fail(
        &mut self,
        call: &str,
        record: &Call,
        error: &crate::Error,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        self.reply(call, record, &failure(error), platform)
    }
}
