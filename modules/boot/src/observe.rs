use os_contracts::LAST_TICK;
use os_contracts::os::types::types::{Contract, Plan};
use os_kernel::{Caller, Outcome, Platform, Reason, Request, decode, reject};
use serde_json::{Value, json};

use crate::Controller;

/// The system log role (S10). Lifecycle observations go there when the plan names it.
pub const JOURNAL: &str = "os.journal#Journal";
pub const DISPLAY_MANAGER: &str = "os.displaymanager#DisplayManager";
pub const SUPERVISOR: &str = "os.supervisor#Supervisor";

/// The plan's role for a service, if it has one.
pub fn role(plan: &Plan, service: &str) -> Option<Contract> {
    plan.roles
        .iter()
        .find(|role| role.service == service)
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
                return Err(self.kernel.epoch()?.abandon(&call));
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
        let Some(role) = role(plan, DISPLAY_MANAGER) else {
            return Ok(());
        };
        self.call(&role, "OpenDesktop", &json!({}), platform)
            .map(|_| ())
    }

    /// S09: the watchdog runs apart from its targets. Each platform Run asks the plan's Supervisor to investigate due watches.
    pub fn investigate(&mut self, platform: &mut dyn Platform) -> Outcome<()> {
        let Some(role) = self.supervisor.clone() else {
            return Ok(());
        };
        self.call(&role, "Investigate", &json!({}), platform)
            .map(|_| ())
    }

    /// D05: each faulted program invocation is reported to the journal once, whether or not the journal accepts it.
    pub fn report(&mut self, platform: &mut dyn Platform) {
        let Some(role) = self.journal.clone() else {
            self.faults.clear();
            return;
        };
        for module in std::mem::take(&mut self.faults) {
            let detail = json!({ "category": "program", "detail": format!("{module} faulted and was stopped") });
            if self.call(&role, "Record", &detail, platform).is_err() {
                self.missed += 1;
            }
        }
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
