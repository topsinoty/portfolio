use crate::outcome::failure;
use crate::route::Delivery;
use crate::{Cause, End, Epoch, Id, Outcome, Platform, State};

/// What one scheduling turn did.
#[derive(Debug, PartialEq, Eq)]
pub enum Turn {
    Idle,
    Ran,
    Local(Delivery),
}

impl Epoch {
    /// Recompute every live thread's state from its suspensions and waits, and queue the newly READY (K03, K04).
    /// A provider handles one call at a time, and none before its initial thread is serving (profile, execution).
    pub fn settle(&mut self) {
        let suspended: Vec<_> = self
            .processes
            .iter()
            .filter(|(_, process)| process.suspended)
            .map(|(id, _)| id.clone())
            .collect();
        let starting = self
            .processes
            .iter()
            .filter(|(_, process)| !process.serving && process.end.is_none());
        let serving: Vec<Id> = self
            .calls
            .values()
            .filter(|call| call.delivered)
            .map(|call| call.provider.clone())
            .chain(starting.map(|(id, _)| id.clone()))
            .collect();
        let queued: Vec<Id> = self
            .calls
            .iter()
            .filter(|(_, call)| !call.delivered && serving.contains(&call.provider))
            .map(|(id, _)| id.clone())
            .collect();
        for (id, thread) in &mut self.threads {
            if matches!(thread.state, State::Terminated | State::Running) {
                continue;
            }
            thread.state = if thread.suspended || suspended.contains(&thread.process) {
                State::Suspended
            } else if thread.waiting
                || thread
                    .call
                    .as_ref()
                    .is_some_and(|call| queued.contains(call))
            {
                State::Waiting
            } else {
                State::Ready
            };
            if thread.state == State::Ready && !self.ready.contains(id) {
                self.ready.push_back(id.clone());
            }
        }
    }

    pub fn release(&mut self, thread: &str) {
        if let Some(found) = self.threads.get_mut(thread) {
            found.suspended = false;
        }
        self.settle();
    }

    /// K03: dispatch the next READY thread once, round robin, and act on why it returned.
    pub fn turn(&mut self, platform: &mut dyn Platform) -> Outcome<Turn> {
        let Some(thread) = self.ready.pop_front() else {
            return Ok(Turn::Idle);
        };
        let Some(found) = self.threads.get_mut(&thread) else {
            return Ok(Turn::Ran);
        };
        if found.state != State::Ready {
            return Ok(Turn::Ran);
        }
        found.state = State::Running;
        let process = found.process.clone();
        let call = found.call.clone();
        if let Some(call) = call.as_ref().and_then(|id| self.calls.get_mut(id)) {
            call.delivered = true;
        }
        let domain = self
            .processes
            .get(&process)
            .map(|owner| owner.domain.clone())
            .unwrap_or_default();
        let returned = platform.dispatch(&domain, &thread, self.capacity.budget);
        if let Some(found) = self.threads.get_mut(&thread) {
            found.state = State::Ready;
        }
        match returned {
            Ok((cause, Some(_))) if cause != Cause::Exit => {
                return self
                    .end(&process, End::Faulted, None, platform)
                    .map(|()| Turn::Ran);
            }
            Ok((Cause::Yield | Cause::Expired, _)) => {}
            Ok((Cause::Trap, _)) => {
                let (alias, operation, payload) = platform.receive(&domain, &thread)?;
                let (Some(alias), Some(operation)) = (alias, operation) else {
                    return self
                        .end(&process, End::Faulted, None, platform)
                        .map(|()| Turn::Ran);
                };
                if let Some(delivery) =
                    self.route(&process, &thread, &alias, &operation, payload, platform)?
                {
                    return Ok(Turn::Local(delivery));
                }
            }
            Ok((Cause::Exit, code)) => self.exited(&process, &thread, code, call, platform)?,
            Ok((Cause::Fault, _)) | Err(_) => {
                return self
                    .end(&process, End::Faulted, None, platform)
                    .map(|()| Turn::Ran);
            }
        }
        self.settle();
        Ok(Turn::Ran)
    }

    /// A handler's result goes to its caller. The initial thread keeps serving after it returns (profile, execution).
    fn exited(
        &mut self,
        process: &str,
        thread: &str,
        code: Option<i32>,
        call: Option<String>,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let initial = self
            .processes
            .get(process)
            .and_then(|owner| owner.threads.first())
            .is_some_and(|first| first == thread);
        if let Some(owner) = self.processes.get_mut(process) {
            owner.last_code = code.or(owner.last_code);
        }
        if let Some(found) = self.threads.get_mut(thread) {
            if initial {
                found.waiting = true;
                if let Some(owner) = self.processes.get_mut(process) {
                    owner.serving = true;
                }
            } else {
                found.state = State::Terminated;
            }
        }
        let Some((id, call)) = call.and_then(|id| self.calls.remove(&id).map(|found| (id, found)))
        else {
            return Ok(());
        };
        let domain = self
            .processes
            .get(process)
            .map(|owner| owner.domain.clone())
            .unwrap_or_default();
        let result = match platform.receive(&domain, thread) {
            Ok((_, _, payload)) => payload,
            Err(error) => failure(&error),
        };
        if crate::outcome::parse(&result).is_none() {
            let broken = os_contracts::interrupted(os_contracts::Outcome::Failed);
            self.reply(&id, &call, &failure(&broken), platform)?;
            return self.end(process, End::Faulted, None, platform);
        }
        self.reply(&id, &call, &result, platform)
    }
}
