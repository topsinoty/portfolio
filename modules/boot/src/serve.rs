use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use os_contracts::os::types::types::{Contract, Manifest, Right};
use os_kernel::{Delivery, Outcome, Platform, Reason, name, reject};
use serde_json::{Value, json};

use crate::Controller;

fn field(arguments: &Value, key: &str) -> Outcome<String> {
    arguments
        .get(key)
        .and_then(Value::as_str)
        .filter(|text| !text.is_empty())
        .map_or_else(|| reject(Reason::Invalid), |text| Ok(text.to_owned()))
}

fn contract(value: Option<&Value>) -> Outcome<Contract> {
    let Some(value) = value else {
        return reject(Reason::Invalid);
    };
    Ok(Contract {
        service: field(value, "service")?,
        version: field(value, "version")?,
        pin: field(value, "pin")?,
    })
}

impl Controller {
    /// Answer a process's call to the kernel's or the loader's own contract, as that process (I02).
    pub fn serve(&mut self, delivery: Delivery, platform: &mut dyn Platform) -> Outcome<()> {
        let arguments: Value = serde_json::from_slice(&delivery.payload).unwrap_or(Value::Null);
        let result = if (delivery.service.as_str(), delivery.operation.as_str())
            == ("os.loader#Loader", "Replace")
        {
            match self.replace(&delivery, &arguments, platform) {
                Ok(()) => return Ok(()),
                Err(error) => Err(error),
            }
        } else {
            self.handle(&delivery, &arguments, platform)
        };
        self.reply(&delivery.thread, result, platform)
    }

    /// Answer a trapped thread with an operation's output or its error.
    pub fn reply(
        &mut self,
        thread: &str,
        result: Outcome<Value>,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let payload = match result {
            Ok(value) => json!({ "ok": value }).to_string().into_bytes(),
            Err(error) => os_kernel::failure(&error),
        };
        self.kernel.epoch()?.answer(thread, &payload, platform)
    }

    /// L08: begin a replacement for the caller. The answer comes from `settle` at cutover or failure.
    fn replace(
        &mut self,
        delivery: &Delivery,
        arguments: &Value,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let deadline = platform
            .now()?
            .saturating_add(self.profile.transition_ticks);
        let waiter = (Some(delivery.thread.clone()), deadline);
        let instance = field(arguments, "instance")?;
        let artifact = blob(arguments.get("artifact"))?;
        let epoch = self.kernel.epoch()?;
        self.loader
            .replace(&instance, &artifact, waiter, epoch, platform)
    }

    /// L08 to L10: withdraw dead providers, then cut over or drop each pending replacement and answer its waiter.
    pub fn settle(&mut self, platform: &mut dyn Platform) -> Outcome<()> {
        let now = platform.now()?;
        let epoch = self.kernel.epoch()?;
        self.loader.sweep(epoch)?;
        for module in self.loader.invoke(epoch, platform)? {
            self.faults.push(module);
        }
        let settled = self.loader.settle(now, epoch, platform)?;
        for (waiter, result) in settled {
            if let Some(thread) = waiter {
                let output = result.map(|replacement| json!({ "replacement": replacement }));
                self.reply(&thread, output, platform)?;
            }
        }
        Ok(())
    }

    fn handle(
        &mut self,
        delivery: &Delivery,
        arguments: &Value,
        platform: &mut dyn Platform,
    ) -> Outcome<Value> {
        let caller = &delivery.caller;
        let text = |key: &str| field(arguments, key);
        let epoch = self.kernel.epoch()?;
        let one = |key: &str, value: Outcome<Value>| value.map(|value| json!({ key: value }));
        let done = |value: Outcome<()>| value.map(|()| json!({}));
        match (delivery.service.as_str(), delivery.operation.as_str()) {
            ("os.process#Process", "Inspect") => one(
                "state",
                epoch
                    .inspect(&text("target")?)
                    .map(|state| json!(name(&state))),
            ),
            ("os.process#Process", "Suspend") => done(epoch.suspend(caller, &text("target")?)),
            ("os.process#Process", "Resume") => done(epoch.resume(caller, &text("target")?)),
            ("os.process#Process", "Kill") => done(epoch.kill(caller, &text("process")?, platform)),
            ("os.process#Process", "Yield") => Ok(json!({})),
            ("os.process#Process", "Origin") => epoch
                .origin(&delivery.thread)
                .map(|(process, tick)| json!({ "process": process, "tick": tick })),
            ("os.process#Process", "Wait") => match epoch.wait(caller, &text("process")?)? {
                Some((end, code)) => Ok(json!({ "end": name(&end), "code": code })),
                None => reject(Reason::Busy),
            },
            ("os.process#Process", "ForkThread") => one(
                "thread",
                epoch
                    .fork_thread(caller, &text("process")?, &text("entry")?, b"{}", platform)
                    .map(Value::from),
            ),
            ("os.kernel#Kernel", "Grant") => {
                let right = arguments.get("right").map_or_else(
                    || reject(Reason::Invalid),
                    |right| {
                        Ok(Right {
                            subject: field(right, "subject")?,
                            target: field(right, "target")?,
                            action: field(right, "action")?,
                        })
                    },
                )?;
                one("grant", epoch.grant(caller, right).map(Value::from))
            }
            ("os.kernel#Kernel", "Revoke") => done(epoch.revoke(caller, &text("grant")?, platform)),
            ("os.kernel#Kernel", "Reserve") => {
                let amount = arguments
                    .get("amount")
                    .and_then(Value::as_u64)
                    .map_or_else(|| reject(Reason::Invalid), Ok)?;
                one(
                    "lease",
                    epoch
                        .reserve(caller, &text("process")?, &text("resource")?, amount)
                        .map(Value::from),
                )
            }
            ("os.kernel#Kernel", "Release") => done(epoch.release_lease(caller, &text("lease")?)),
            ("os.loader#Loader", "Require") => {
                let role = contract(arguments.get("role"))?;
                one(
                    "instance",
                    self.loader.require(&role, epoch, platform).map(Value::from),
                )
            }
            ("os.loader#Loader", "Locate") => one(
                "process",
                self.loader.locate(&text("instance")?).map(Value::from),
            ),
            ("os.loader#Loader", "Deactivate") => {
                done(self.loader.deactivate(&text("instance")?, epoch, platform))
            }
            ("os.loader#Loader", "Activate") => one(
                "instance",
                self.loader
                    .activate(&text("module")?, epoch, platform)
                    .map(Value::from),
            ),
            ("os.loader#Loader", "Unload") => done(self.loader.unload(&text("module")?)),
            ("os.loader#Loader", "Inspect") => self
                .loader
                .inspect(&blob(arguments.get("artifact"))?)
                .map(|(module, manifest, _)| json!({ "module": module, "manifest": wire(&manifest) })),
            ("os.loader#Loader", "Load") => one(
                "module",
                self.loader
                    .load(&blob(arguments.get("artifact"))?)
                    .map(Value::from),
            ),
            _ => reject(Reason::Denied),
        }
    }
}

/// A blob crosses as a base64 string (profile, transport).
fn blob(value: Option<&Value>) -> Outcome<Vec<u8>> {
    value
        .and_then(Value::as_str)
        .and_then(|text| STANDARD.decode(text).ok())
        .map_or_else(|| reject(Reason::Invalid), Ok)
}

/// A manifest in its Smithy member names, as the wire carries it (profile, transport).
fn wire(manifest: &Manifest) -> Value {
    let contract = |found: &Contract| json!({ "service": found.service, "version": found.version, "pin": found.pin });
    json!({
        "name": manifest.name,
        "version": manifest.version,
        "profile": manifest.profile,
        "imagePin": manifest.image_pin,
        "imports": manifest.imports.iter().map(|import| json!({
            "alias": import.alias,
            "contract": contract(&import.contract),
            "optional": import.optional,
        })).collect::<Vec<_>>(),
        "exports": manifest.exports.iter().map(contract).collect::<Vec<_>>(),
        "needs": manifest.needs.iter().map(|need| json!({ "target": need.target, "action": need.action })).collect::<Vec<_>>(),
        "limits": {
            "memoryBytes": manifest.limits.memory_bytes,
            "threads": manifest.limits.threads,
            "outstandingCalls": manifest.limits.outstanding_calls,
        },
    })
}
