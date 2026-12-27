use os_contracts::os::types::types::{Contract, Plan};
use os_kernel::{Caller, Outcome, Platform, Reason, Request, decode, reject};
use serde_json::{Value, json};

use crate::Controller;

/// The system log role (S10). Lifecycle observations go there when the plan names it.
pub const JOURNAL: &str = "os.journal#Journal";
pub const DISPLAY_MANAGER: &str = "os.displaymanager#DisplayManager";
/// P02: the last tick a deadline may name (profile, clock overflow). A later one is INVALID before anything waits.
pub const LAST_TICK: u64 = 1 << 53;

/// The plan's DisplayManager role, if it has one.
pub fn desktop(plan: &Plan) -> Option<Contract> {
    plan.roles
        .iter()
        .find(|role| role.service == DISPLAY_MANAGER)
        .cloned()
}

impl Controller {
    /// Call an operation of a live role provider as the controller and wait for its outcome (D02, D05).
    pub fn call(
        &mut self,
        role: &Contract,
        operation: &str,
        input: &Value,
        platform: &mut dyn Platform,
    ) -> Outcome<Value> {
        let deadline = platform
            .now()?
            .checked_add(self.profile.transition_ticks)
            .filter(|deadline| *deadline <= LAST_TICK);
        let Some(deadline) = deadline else {
            return reject(Reason::Invalid);
        };
        let instance = self.loader.require(role, self.kernel.epoch()?, platform)?;
        let process = self.loader.locate(&instance)?;
        let payload = input.to_string().into_bytes();
        let request = Request {
            service: &role.service,
            operation,
            payload: &payload,
        };
        let call =
            self.kernel
                .epoch()?
                .invoke(&Caller::Controller, &process, &request, platform)?;
        loop {
            if let Some(result) = self.kernel.epoch()?.take(&call) {
                return decode(&result);
            }
            if platform.now()? >= deadline {
                self.kernel.epoch()?.abandon(&call);
                return reject(Reason::Timeout);
            }
            self.run(self.profile.capacity.budget, platform)?;
        }
    }

    pub fn observe(
        &mut self,
        plan: &Plan,
        category: &str,
        detail: &str,
        platform: &mut dyn Platform,
    ) -> Outcome<()> {
        let Some(role) = plan.roles.iter().find(|role| role.service == JOURNAL) else {
            return Ok(());
        };
        self.call(
            role,
            "Record",
            &json!({ "category": category, "detail": detail }),
            platform,
        )
        .map(|_| ())
    }

    /// D02: the desktop is requested by its role, whichever module the plan bound to it.
    pub fn open_desktop(&mut self, plan: &Plan, platform: &mut dyn Platform) -> Outcome<()> {
        let Some(role) = desktop(plan) else {
            return Ok(());
        };
        self.call(&role, "OpenDesktop", &json!({}), platform)
            .map(|_| ())
    }

    /// Boot Deliver: one user action for the live DisplayManager. Opening the desktop stays the system's own request (D02).
    pub fn deliver(
        &mut self,
        operation: &str,
        input: &[u8],
        platform: &mut dyn Platform,
    ) -> Outcome<Vec<u8>> {
        if self.epoch.is_none() {
            return reject(Reason::Closed);
        }
        let Ok(input) = serde_json::from_slice::<Value>(input) else {
            return reject(Reason::Invalid);
        };
        if operation == "OpenDesktop" || !input.is_object() {
            return reject(Reason::Invalid);
        }
        let Some(role) = self.desktop.clone() else {
            return reject(Reason::Missing);
        };
        let output = self.call(&role, operation, &input, platform)?;
        Ok(output.to_string().into_bytes())
    }
}
