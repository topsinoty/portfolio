mod model;

use model::{
    Config, Effect, MAXIMUM_BYTES, Message, Session, State, base, expired, file_path,
    parse_address, prefix, session_id,
};
use std::collections::BTreeMap;
use topsi_core::Package;

pub struct Preview {
    sessions: BTreeMap<String, Session>,
}

impl Package for Preview {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = State;
    type Error = &'static str;

    fn new(_: Config) -> Result<Self, Self::Error> {
        Ok(Self {
            sessions: BTreeMap::new(),
        })
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        match message {
            Message::Address { pathname } => Ok(parse_address(&pathname).map_or_else(
                || vec![Effect::Missing],
                |(session, generation, path)| {
                    vec![Effect::Address {
                        session,
                        generation,
                        path,
                    }]
                },
            )),
            Message::Deliver {
                session,
                generation,
                files,
                now,
            } => self.deliver(session, generation, files, now),
            Message::Read { pathname, now } => self.read(pathname, now),
            Message::Discard { session } => self.discard(session),
            Message::Sweep { now } => Ok(self.sweep(now)),
        }
    }

    fn save(&self) -> State {
        State {
            sessions: self.sessions.clone(),
        }
    }

    fn restore(state: State) -> Result<Self, Self::Error> {
        if state
            .sessions
            .iter()
            .any(|(id, session)| !session_id(id) || session.generation == 0)
        {
            return Err("INVALID_SESSION");
        }
        Ok(Self {
            sessions: state.sessions,
        })
    }
}

impl Preview {
    fn deliver(
        &mut self,
        session: String,
        generation: u64,
        files: Vec<(String, serde_bytes::ByteBuf)>,
        now: u64,
    ) -> Result<Vec<Effect>, &'static str> {
        if !session_id(&session) || generation == 0 {
            return Ok(vec![Effect::Refused {
                reason: "The preview address was not understood".into(),
            }]);
        }
        if self
            .sessions
            .get(&session)
            .is_some_and(|state| generation <= state.generation)
        {
            return Ok(vec![Effect::Refused {
                reason: format!("Generation {generation} is older than the preview"),
            }]);
        }
        let mut size = 0_usize;
        for (path, bytes) in &files {
            if !file_path(path) {
                return Ok(vec![Effect::Refused {
                    reason: format!("{path} is not a valid path"),
                }]);
            }
            size = size.saturating_add(bytes.len());
        }
        if size > MAXIMUM_BYTES {
            return Ok(vec![Effect::Refused {
                reason: "The build is larger than 64 MB".into(),
            }]);
        }
        let mut effects = files
            .into_iter()
            .map(|(path, bytes)| Effect::Put {
                key: format!("{}{path}", base(&session, generation)),
                bytes,
            })
            .collect::<Vec<_>>();
        if let Some(previous) = self.sessions.get(&session) {
            effects.push(Effect::Drop {
                prefix: format!("{}{}/", prefix(&session), previous.generation),
            });
        }
        self.sessions.insert(
            session,
            Session {
                generation,
                seen: now,
            },
        );
        effects.extend(self.sweep(now));
        effects.push(Effect::Save {
            sessions: self.sessions.clone(),
        });
        effects.push(Effect::Stored { generation });
        Ok(effects)
    }

    fn read(&mut self, pathname: String, now: u64) -> Result<Vec<Effect>, &'static str> {
        let Some((session, generation, path)) = parse_address(&pathname) else {
            return Ok(vec![Effect::Missing]);
        };
        let mut effects = self.sweep(now);
        let found = self
            .sessions
            .get(&session)
            .is_some_and(|state| state.generation == generation);
        if found {
            self.sessions.insert(
                session.clone(),
                Session {
                    generation,
                    seen: now,
                },
            );
            effects.push(Effect::Save {
                sessions: self.sessions.clone(),
            });
            effects.push(Effect::Get {
                key: format!("{}{path}", base(&session, generation)),
            });
        } else if !effects.is_empty() {
            effects.push(Effect::Save {
                sessions: self.sessions.clone(),
            });
            effects.push(Effect::Missing);
        } else {
            effects.push(Effect::Missing);
        }
        Ok(effects)
    }

    fn discard(&mut self, session: String) -> Result<Vec<Effect>, &'static str> {
        if !session_id(&session) {
            return Ok(vec![Effect::Refused {
                reason: "The preview address was not understood".into(),
            }]);
        }
        self.sessions.remove(&session);
        Ok(vec![
            Effect::Drop {
                prefix: prefix(&session),
            },
            Effect::Save {
                sessions: self.sessions.clone(),
            },
            Effect::Discarded,
        ])
    }

    fn sweep(&mut self, now: u64) -> Vec<Effect> {
        let mut effects = expired(&self.sessions, now)
            .into_iter()
            .map(|id| {
                self.sessions.remove(&id);
                Effect::Drop {
                    prefix: prefix(&id),
                }
            })
            .collect::<Vec<_>>();
        if !effects.is_empty() {
            effects.push(Effect::Save {
                sessions: self.sessions.clone(),
            });
        }
        effects
    }
}

topsi_core::export!(Preview);

#[cfg(test)]
mod tests {
    use super::{Config, Effect, Message, Preview, Session};
    use std::collections::BTreeMap;
    use topsi_core::Package;

    const SESSION: &str = "6f1c2f0e-8c1b-4d0b-9a4e-2f1d3c4b5a69";

    #[test]
    fn delivery_replaces_only_the_session_generation_and_saves_state() {
        let mut preview = Preview::new(Config {}).expect("create preview");
        let first = preview
            .step(Message::Deliver {
                session: SESSION.into(),
                generation: 1,
                files: vec![("/index.html".into(), vec![1].into())],
                now: 10,
            })
            .expect("deliver first generation");
        assert!(matches!(
            first.last(),
            Some(Effect::Stored { generation: 1 })
        ));
        let second = preview
            .step(Message::Deliver {
                session: SESSION.into(),
                generation: 2,
                files: vec![("/index.html".into(), vec![2].into())],
                now: 20,
            })
            .expect("deliver second generation");
        assert!(
            second
                .iter()
                .any(|effect| matches!(effect, Effect::Drop { .. }))
        );
        assert!(matches!(
            preview.save().sessions.get(SESSION),
            Some(Session {
                generation: 2,
                seen: 20
            })
        ));
    }

    #[test]
    fn a_stale_generation_is_refused_without_changing_saved_state() {
        let mut preview = Preview {
            sessions: BTreeMap::from([(
                SESSION.into(),
                Session {
                    generation: 2,
                    seen: 10,
                },
            )]),
        };
        let effects = preview
            .step(Message::Deliver {
                session: SESSION.into(),
                generation: 2,
                files: vec![],
                now: 20,
            })
            .expect("deliver is a normal refusal");
        assert!(matches!(effects.as_slice(), [Effect::Refused { .. }]));
        assert!(matches!(
            preview.save().sessions.get(SESSION),
            Some(Session {
                generation: 2,
                seen: 10
            })
        ));
    }

    #[test]
    fn reads_touch_only_the_live_generation_and_expire_old_sessions() {
        let stale = "0b5a3c1d-2e4f-4a6b-8c9d-1e2f3a4b5c6d";
        let mut preview = Preview {
            sessions: BTreeMap::from([
                (
                    SESSION.into(),
                    Session {
                        generation: 2,
                        seen: 100,
                    },
                ),
                (
                    stale.into(),
                    Session {
                        generation: 1,
                        seen: 0,
                    },
                ),
            ]),
        };
        let effects = preview
            .step(Message::Read {
                pathname: format!("/s/{SESSION}/2/"),
                now: 1_800_050,
            })
            .expect("read address");
        assert!(
            effects
                .iter()
                .any(|effect| matches!(effect, Effect::Get { .. }))
        );
        assert!(!preview.save().sessions.contains_key(stale));
        assert_eq!(preview.save().sessions[SESSION].seen, 1_800_050);
    }
}
