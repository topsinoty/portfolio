use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use os_contracts::os::types::types::{Contract, Right};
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
        let result = self.handle(&delivery, &arguments, platform);
        let payload = match result {
            Ok(value) => json!({ "ok": value }).to_string().into_bytes(),
            Err(error) => os_kernel::failure(&error),
        };
        self.kernel
            .epoch()?
            .answer(&delivery.thread, &payload, platform)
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
