use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tsify::Tsify;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "lowercase")]
pub enum Fault {
    Hung,
    Memory,
    Crash,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct WatchPolicy {
    pub interval: f64,
    pub deadline: f64,
    pub budget: f64,
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct Pulse {
    pub resident: f64,
    #[serde(default)]
    #[tsify(optional)]
    pub heap: Option<f64>,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum WatchCommand {
    Start { id: u32, policy: WatchPolicy },
    Timer { id: u32, token: u32 },
    Pong { id: u32, token: u32, pulse: Pulse },
    Crash { id: u32, token: u32 },
    Stop { id: u32 },
}

#[derive(Clone, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct WatchState {
    id: u32,
    policy: WatchPolicy,
    token: u32,
    deadline: bool,
}

#[derive(Debug, Serialize, Deserialize, Tsify)]
#[serde(tag = "type", rename_all = "camelCase")]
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

#[cfg(test)]
mod tests {
    use super::{Fault, Pulse, WatchCommand, WatchEffect, WatchPolicy, Watchers};

    fn start() -> (Watchers, Vec<WatchEffect>) {
        let mut watchers = Watchers::default();
        let effects = watchers.step(WatchCommand::Start {
            id: 1,
            policy: WatchPolicy {
                interval: 10.0,
                deadline: 4.0,
                budget: 100.0,
            },
        });
        (watchers, effects)
    }

    #[test]
    fn timeout_fails_a_hung_watch_and_ignores_stale_timers() {
        let (mut watchers, _) = start();
        assert!(matches!(
            watchers
                .step(WatchCommand::Timer { id: 1, token: 1 })
                .as_slice(),
            [WatchEffect::Failed {
                reason: Fault::Hung,
                ..
            }]
        ));
        assert!(
            watchers
                .step(WatchCommand::Timer { id: 1, token: 1 })
                .is_empty()
        );
    }

    #[test]
    fn healthy_pulses_cancel_the_deadline_and_schedule_the_next_check() {
        let (mut watchers, _) = start();
        let effects = watchers.step(WatchCommand::Pong {
            id: 1,
            token: 1,
            pulse: Pulse {
                resident: 50.0,
                heap: Some(60.0),
            },
        });
        assert!(matches!(
            effects.as_slice(),
            [
                WatchEffect::Cancel { token: 1, .. },
                WatchEffect::Schedule {
                    token: 2,
                    delay: 10.0,
                    ..
                }
            ]
        ));
    }

    #[test]
    fn memory_and_crash_faults_stop_the_watch() {
        let (mut watchers, _) = start();
        let effects = watchers.step(WatchCommand::Pong {
            id: 1,
            token: 1,
            pulse: Pulse {
                resident: 101.0,
                heap: None,
            },
        });
        assert!(matches!(
            effects.last(),
            Some(WatchEffect::Failed {
                reason: Fault::Memory,
                ..
            })
        ));
        assert!(
            watchers
                .step(WatchCommand::Crash { id: 1, token: 1 })
                .is_empty()
        );
    }
}
