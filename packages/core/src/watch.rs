use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
#[cfg(feature = "bindgen")]
use tsify::Tsify;

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "lowercase")]
pub enum Fault {
    Hung,
    Memory,
    Crash,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct WatchPolicy {
    pub interval: f64,
    pub deadline: f64,
    pub budget: f64,
}

#[derive(Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct Pulse {
    pub resident: f64,
    #[serde(default)]
    #[cfg_attr(feature = "bindgen", tsify(optional))]
    pub heap: Option<f64>,
}

#[derive(Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub enum WatchCommand {
    Start { id: u32, policy: WatchPolicy },
    Timer { id: u32, token: u32 },
    Pong { id: u32, token: u32, pulse: Pulse },
    Crash { id: u32, token: u32 },
    Stop { id: u32 },
}

#[derive(Clone, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub struct WatchState {
    pub(crate) id: u32,
    pub(crate) policy: WatchPolicy,
    pub(crate) token: u32,
    pub(crate) deadline: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "bindgen", derive(Tsify))]
#[serde(rename_all = "camelCase")]
pub enum WatchEffect {
    Ping { id: u32, token: u32 },
    Schedule { id: u32, token: u32, delay: f64 },
    Cancel { id: u32, token: u32 },
    Failed { id: u32, reason: Fault },
    Stopped { id: u32 },
    Rejected { id: u32, error: String },
}

#[derive(Default)]
pub struct Watchers(BTreeMap<u32, WatchState>);

impl Watchers {
    pub fn restore(states: Vec<WatchState>) -> Self {
        Self(states.into_iter().map(|state| (state.id, state)).collect())
    }

    pub fn save(&self) -> Vec<WatchState> {
        self.0.values().cloned().collect()
    }

    pub fn step(&mut self, command: WatchCommand) -> Vec<WatchEffect> {
        match command {
            WatchCommand::Start { id, policy } => self.start(id, policy),
            WatchCommand::Timer { id, token } => self.timer(id, token),
            WatchCommand::Pong { id, token, pulse } => self.pong(id, token, pulse),
            WatchCommand::Crash { id, token } => self.crash(id, token),
            WatchCommand::Stop { id } => self.stop(id),
        }
    }

    fn start(&mut self, id: u32, policy: WatchPolicy) -> Vec<WatchEffect> {
        if self.0.contains_key(&id) || !valid(&policy) {
            return vec![WatchEffect::Rejected {
                id,
                error: "INVALID_POLICY".into(),
            }];
        }
        let state = WatchState {
            id,
            policy,
            token: 1,
            deadline: true,
        };
        let effects = ping(&state);
        self.0.insert(id, state);
        effects
    }

    fn timer(&mut self, id: u32, token: u32) -> Vec<WatchEffect> {
        let Some(state) = self.0.get_mut(&id).filter(|state| state.token == token) else {
            return vec![];
        };
        if state.deadline {
            self.0.remove(&id);
            return vec![WatchEffect::Failed {
                id,
                reason: Fault::Hung,
            }];
        }
        state.token = state.token.wrapping_add(1);
        state.deadline = true;
        ping(state)
    }

    fn pong(&mut self, id: u32, token: u32, pulse: Pulse) -> Vec<WatchEffect> {
        let Some(state) = self
            .0
            .get_mut(&id)
            .filter(|state| state.token == token && state.deadline)
        else {
            return vec![];
        };
        let cancel = WatchEffect::Cancel { id, token };
        if !pulse.resident.is_finite()
            || pulse.heap.is_some_and(|heap| !heap.is_finite())
            || pulse.resident.max(pulse.heap.unwrap_or_default()) > state.policy.budget
        {
            self.0.remove(&id);
            return vec![
                cancel,
                WatchEffect::Failed {
                    id,
                    reason: Fault::Memory,
                },
            ];
        }
        state.token = state.token.wrapping_add(1);
        state.deadline = false;
        vec![cancel, schedule(state)]
    }

    fn crash(&mut self, id: u32, token: u32) -> Vec<WatchEffect> {
        let Some(state) = self.0.get(&id).filter(|state| state.token == token) else {
            return vec![];
        };
        let cancel = WatchEffect::Cancel {
            id,
            token: state.token,
        };
        self.0.remove(&id);
        vec![
            cancel,
            WatchEffect::Failed {
                id,
                reason: Fault::Crash,
            },
        ]
    }

    fn stop(&mut self, id: u32) -> Vec<WatchEffect> {
        match self.0.remove(&id) {
            Some(state) => vec![
                WatchEffect::Cancel {
                    id,
                    token: state.token,
                },
                WatchEffect::Stopped { id },
            ],
            None => vec![],
        }
    }
}

fn valid(policy: &WatchPolicy) -> bool {
    [policy.interval, policy.deadline, policy.budget]
        .iter()
        .all(|value| value.is_finite() && *value >= 0.0)
}

fn ping(state: &WatchState) -> Vec<WatchEffect> {
    vec![
        WatchEffect::Ping {
            id: state.id,
            token: state.token,
        },
        schedule(state),
    ]
}

fn schedule(state: &WatchState) -> WatchEffect {
    WatchEffect::Schedule {
        id: state.id,
        token: state.token,
        delay: if state.deadline {
            state.policy.deadline
        } else {
            state.policy.interval
        },
    }
}
