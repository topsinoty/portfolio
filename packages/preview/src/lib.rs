mod model;
mod policy;

use model::{Config, Effect, MAXIMUM_BYTES, Message, Session, State};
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
    type Error = String;

    fn new(_config: Config) -> Result<Self, Self::Error> {
        Ok(Self {
            sessions: BTreeMap::new(),
        })
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        let effects = match message {
            Message::Deliver {
                session,
                generation,
                files,
                now,
            } => {
                if !model::session_id(&session) || generation == 0 {
                    return Ok(vec![Effect::Refused {
                        reason: "INVALID_PREVIEW".into(),
                    }]);
                }
                let mut total = 0usize;
                for (path, bytes) in &files {
                    if !model::file_path(path) {
                        return Ok(vec![Effect::Refused {
                            reason: "INVALID_PREVIEW".into(),
                        }]);
                    }
                    total += bytes.len();
                }
                if total > MAXIMUM_BYTES {
                    return Ok(vec![Effect::Refused {
                        reason: "PREVIEW_TOO_LARGE".into(),
                    }]);
                }
                let mut out = Vec::new();
                let base = model::base(&session, generation);
                for (path, bytes) in files {
                    out.push(Effect::Put {
                        key: format!("{base}{path}"),
                        bytes,
                    });
                }
                self.sessions.insert(
                    session,
                    Session {
                        generation,
                        seen: now,
                    },
                );
                out.push(Effect::Save {
                    sessions: self.sessions.clone(),
                });
                out.push(Effect::Stored { generation });
                out
            }
            Message::Read { pathname, now } => {
                let Some((session, generation, path)) = model::parse_address(&pathname) else {
                    return Ok(vec![Effect::Missing]);
                };
                let Some(state) = self.sessions.get_mut(&session) else {
                    return Ok(vec![Effect::Missing]);
                };
                if generation != state.generation {
                    return Ok(vec![Effect::Missing]);
                }
                state.seen = now;
                vec![
                    Effect::Save {
                        sessions: self.sessions.clone(),
                    },
                    Effect::Get {
                        key: format!("{}{path}", model::base(&session, generation)),
                    },
                ]
            }
            Message::Address { pathname } => {
                if let Some((session, generation, path)) = model::parse_address(&pathname) {
                    vec![Effect::Address {
                        session,
                        generation,
                        path,
                    }]
                } else {
                    vec![Effect::Missing]
                }
            }
            Message::Discard { session } => {
                if self.sessions.remove(&session).is_some() {
                    vec![
                        Effect::Drop {
                            prefix: model::prefix(&session),
                        },
                        Effect::Save {
                            sessions: self.sessions.clone(),
                        },
                        Effect::Discarded,
                    ]
                } else {
                    vec![Effect::Discarded]
                }
            }
            Message::Sweep { now } => {
                let expired = model::expired(&self.sessions, now);
                let mut out = Vec::new();
                for id in expired {
                    self.sessions.remove(&id);
                    out.push(Effect::Drop {
                        prefix: model::prefix(&id),
                    });
                }
                if !out.is_empty() {
                    out.push(Effect::Save {
                        sessions: self.sessions.clone(),
                    });
                }
                out
            }
            Message::Base {
                session,
                generation,
            } => vec![Effect::Base {
                path: model::base(&session, generation),
            }],
            Message::Headers { site } => vec![Effect::Headers {
                headers: policy::preview_headers(&site),
            }],
            Message::Host { site, pathname } => vec![policy::host(&site, &pathname)],
            Message::LinkPolicy => vec![Effect::LinkPolicy {
                remove_attributes: policy::removed_link_attributes(),
            }],
        };
        Ok(effects)
    }

    fn save(&self) -> State {
        State {
            sessions: self.sessions.clone(),
        }
    }

    fn restore(state: State) -> Result<Self, Self::Error> {
        Ok(Self {
            sessions: state.sessions,
        })
    }
}

topsi_core::export!(Preview);
