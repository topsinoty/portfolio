use crate::epoch::Call;
use crate::outcome::failure;
use crate::{Caller, Epoch, Id, Outcome, Platform, Reason, State, reject};

/// Providers the trusted image serves itself rather than a process.
pub const LOCAL: [&str; 2] = ["kernel", "loader"];

/// The provider of every facility: calls to it go to the platform through Access.
pub const PLATFORM: &str = "platform";

/// Whether a link target is served by the trusted image or the platform rather than by a process.
pub fn served(provider: &str) -> bool {
    LOCAL.contains(&provider) || provider == PLATFORM
}

/// The trusted image's own provider of a contract, if it serves it itself.
pub fn local(service: &str) -> Option<&'static str> {
    match service {
        "os.kernel#Kernel" | "os.process#Process" => Some("kernel"),
        "os.loader#Loader" => Some("loader"),
        _ => None,
    }
}

/// A trapped invocation the trusted image answers itself: the kernel's or the loader's own contracts.
#[derive(Debug, PartialEq, Eq)]
pub struct Delivery {
    pub caller: Caller,
    pub thread: Id,
    pub service: Id,
    pub operation: Id,
    pub payload: Vec<u8>,
}

impl Epoch {
    /// I04, Q01 and Q03: check the link and the right for this operation, then admit the call or reject it before any effect.
    pub fn route(
        &mut self,
        consumer: &str,
        thread: &str,
        alias: &str,
        operation: &str,
        payload: Vec<u8>,
        platform: &mut dyn Platform,
    ) -> Outcome<Option<Delivery>> {
        let key = (consumer.to_owned(), alias.to_owned());
        let admitted = match self.links.get(&key) {
            None => Err(os_contracts::rejected(Reason::Denied)),
            Some(link) if !self.holds(consumer, &link.contract.service, operation) => {
                Err(os_contracts::rejected(Reason::Denied))
            }
            Some(_) if payload.len() as u64 > self.capacity.max_payload_bytes => {
                Err(os_contracts::rejected(Reason::Exhausted))
            }
            Some(link) => Ok((link.provider.clone(), link.contract.service.clone())),
        };
        let (provider, service) = match admitted {
            Ok(found) => found,
            Err(error) => {
                return self
                    .answer(thread, &failure(&error), platform)
                    .map(|()| None);
            }
        };
        if provider == PLATFORM {
            let result = platform
                .access(&service, operation, &payload)
                .unwrap_or_else(|error| failure(&error));
            return self.answer(thread, &result, platform).map(|()| None);
        }
        if LOCAL.contains(&provider.as_str()) {
            self.wait_on(thread);
            return Ok(Some(Delivery {
                caller: Caller::Process(consumer.to_owned()),
                thread: thread.to_owned(),
                service,
                operation: operation.to_owned(),
                payload,
            }));
        }
        let pending = self
            .calls
            .values()
            .filter(|call| call.provider == provider)
            .count() as u64;
        let outstanding = self
            .calls
            .values()
            .filter(|call| call.consumer == consumer)
            .count() as u64;
        let limit = self
            .processes
            .get(consumer)
            .map_or(0, |process| process.limits.outstanding_calls);
        if pending >= self.capacity.queue || outstanding >= limit {
            return self
                .answer(
                    thread,
                    &failure(&os_contracts::rejected(Reason::Busy)),
                    platform,
                )
                .map(|()| None);
        }
        let request = crate::invoke::Request {
            service: &service,
            operation,
            payload: &payload,
        };
        if let Err(error) = self.deliver(consumer, thread, &provider, &request, platform) {
            return self
                .answer(thread, &failure(&error), platform)
                .map(|()| None);
        }
        self.wait_on(thread);
        Ok(None)
    }

    fn wait_on(&mut self, thread: &str) {
        if let Some(found) = self.threads.get_mut(thread) {
            found.waiting = true;
        }
        self.settle();
    }

    /// Hand a waiting or trapped thread its outcome and make it eligible again.
    pub fn answer(
        &mut self,
        thread: &str,
        payload: &[u8],
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let Some(found) = self.threads.get_mut(thread) else {
            return Ok(());
        };
        if found.state == State::Terminated {
            return Ok(());
        }
        found.waiting = false;
        let process = found.process.clone();
        let domain = self
            .processes
            .get(&process)
            .map(|owner| owner.domain.clone())
            .unwrap_or_default();
        platform.transfer(&domain, thread, None, payload)?;
        self.settle();
        Ok(())
    }

    /// Origin: the caller and acceptance tick of the call this thread handles, as the kernel recorded them.
    pub fn origin(&self, thread: &str) -> Outcome<(Id, u64)> {
        self.calls
            .values()
            .find(|call| call.handler.as_deref() == Some(thread))
            .map_or_else(
                || reject(Reason::Missing),
                |call| Ok((call.consumer.clone(), call.tick)),
            )
    }

    /// Q06 and F08: calls to a stopped provider end CLOSED before delivery and UNKNOWN after it.
    pub fn fail_calls_to(&mut self, provider: &str, platform: &mut dyn Platform) -> Outcome<()> {
        let ended: Vec<(Id, Call)> = self
            .calls
            .iter()
            .filter(|(_, call)| call.provider == provider)
            .map(|(id, call)| (id.clone(), call.clone()))
            .collect();
        for (id, call) in ended {
            self.calls.remove(&id);
            let error = if call.delivered {
                os_contracts::interrupted(os_contracts::Outcome::Unknown)
            } else {
                os_contracts::rejected(Reason::Closed)
            };
            self.fail(&id, &call, &error, platform)?;
        }
        Ok(())
    }

    pub fn close_link(
        &mut self,
        consumer: &str,
        alias: &str,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let Some(link) = self.links.remove(&(consumer.to_owned(), alias.to_owned())) else {
            return Ok(());
        };
        let undelivered: Vec<Id> = self
            .calls
            .iter()
            .filter(|(_, call)| {
                call.consumer == consumer && call.provider == link.provider && !call.delivered
            })
            .map(|(id, _)| id.clone())
            .collect();
        for id in undelivered {
            if let Some(call) = self.calls.remove(&id) {
                if let Some(thread) = call
                    .handler
                    .as_ref()
                    .and_then(|handler| self.threads.get_mut(handler))
                {
                    thread.state = State::Terminated;
                }
                self.answer(
                    &call.caller_thread,
                    &failure(&os_contracts::rejected(Reason::Closed)),
                    platform,
                )?;
            }
        }
        Ok(())
    }
}
