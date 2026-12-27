use os_contracts::os::types::types::{Contract, Plan};
use os_kernel::{Caller, Outcome, Platform, Reason, Request, decode, reject};
use serde_json::{Value, json};

use crate::Controller;

/// The system log role (S10). Lifecycle observations go there when the plan names it.
pub const JOURNAL: &str = "os.journal#Journal";
pub const DISPLAY_MANAGER: &str = "os.displaymanager#DisplayManager";

impl Controller {
    /// Call an operation of a live role provider as the controller and wait for its outcome (D02, D05).
    pub fn call(
        &mut self,
        role: &Contract,
        operation: &str,
        input: &Value,
        platform: &mut dyn Platform,
    ) -> Outcome<Value> {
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
        let deadline = platform
            .now()?
            .saturating_add(self.profile.transition_ticks);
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
        let Some(role) = plan
            .roles
            .iter()
            .find(|role| role.service == DISPLAY_MANAGER)
        else {
            return Ok(());
        };
        self.call(role, "OpenDesktop", &json!({}), platform)
            .map(|_| ())
    }
}
