use crate::Package;
use crate::contract::{
    CoreConfig, CoreEffect, CoreMessage, CoreState, CursorKeys, TerminalConstants,
};
use serde_json::Value;

pub struct Core {
    capacity: usize,
    lines: Vec<String>,
    watchers: crate::watch::Watchers,
}

impl Package for Core {
    type Config = CoreConfig;
    type Message = CoreMessage;
    type Effect = CoreEffect;
    type State = CoreState;
    type Error = std::convert::Infallible;

    fn new(config: Self::Config) -> Result<Self, Self::Error> {
        Ok(Self {
            capacity: config.capacity.unwrap_or(1_000),
            lines: Vec::new(),
            watchers: crate::watch::Watchers::default(),
        })
    }

    fn step(&mut self, message: Self::Message) -> Result<Vec<Self::Effect>, Self::Error> {
        use crate::paths;
        use CoreEffect as E;
        use CoreMessage as M;
        let effect = match message {
            M::Normalize { input, cwd } => match cwd {
                Some(cwd) => paths::absolute(&input, &cwd),
                None => paths::normalize(&input),
            }
            .map_or_else(
                |error| E::Failed {
                    error: error.into(),
                },
                |value| E::Path { value },
            ),
            M::IsFilePath { path } => E::Flag {
                value: paths::file_path(&path),
            },
            M::ExpandHome { path, home } => E::Path {
                value: paths::expand_home(&path, &home),
            },
            M::ParentOf { path } => E::Path {
                value: paths::parent(&path).into(),
            },
            M::NameOf { path } => E::Path {
                value: paths::name(&path).into(),
            },
            M::IsWithin { path, root } => E::Flag {
                value: paths::within(&path, &root),
            },
            M::ComparePaths { left, right } => E::Compared {
                value: paths::compare_paths(&left, &right),
            },
            M::CompareNames { left, right } => E::Compared {
                value: paths::compare_names(&left, &right),
            },
            M::Canonicalize { value } => match serde_json::from_str::<Value>(&value)
                .ok()
                .and_then(|value| serde_jcs::to_string(&value).ok())
            {
                Some(value) => E::Canonicalized { value },
                None => E::Failed {
                    error: "INVALID_JSON".into(),
                },
            },
            M::Terminal => E::TerminalConstants {
                value: Box::new(TerminalConstants {
                    escape_code: crate::terminal::ESCAPE.to_string(),
                    csi: format!("{}[", crate::terminal::ESCAPE),
                    rubout: crate::terminal::RUBOUT.to_string(),
                    backspace_key: "\u{8}".into(),
                    cursor_keys: CursorKeys {
                        up: crate::terminal::UP.into(),
                        down: crate::terminal::DOWN.into(),
                        right: crate::terminal::RIGHT.into(),
                        left: crate::terminal::LEFT.into(),
                        home: crate::terminal::HOME.into(),
                        end: crate::terminal::END.into(),
                        forward_delete: crate::terminal::FORWARD_DELETE.into(),
                    },
                }),
            },
            M::ControlKey { letter } => E::Path {
                value: letter
                    .chars()
                    .next()
                    .map(crate::terminal::control_key)
                    .map_or_else(String::new, |key| key.to_string()),
            },
            M::IsDigits { value } => E::Flag {
                value: value.bytes().all(|byte| byte.is_ascii_digit()),
            },
            M::ContentType { path } => E::Path {
                value: crate::rules::content_type(&path).into(),
            },
            M::FormatLog { level, fields } => E::LogRecord {
                level,
                message: fields.join(" "),
            },
            M::BufferWrite { level, message } => {
                if self.capacity > 0 {
                    self.lines.push(format!("[{level}] {message}"));
                    if self.lines.len() > self.capacity {
                        self.lines.remove(0);
                    }
                }
                E::Lines {
                    value: self.lines.clone(),
                }
            }
            M::BufferLines => E::Lines {
                value: self.lines.clone(),
            },
            M::CheckFingerprint {
                actual_hash,
                expected_hash,
                actual_size,
                expected_size,
            } => {
                if actual_size != expected_size {
                    E::Failed {
                        error: "SIZE_MISMATCH".into(),
                    }
                } else if actual_hash != expected_hash {
                    E::Failed {
                        error: "HASH_MISMATCH".into(),
                    }
                } else {
                    E::Flag { value: true }
                }
            }
            M::CheckLimit {
                current,
                chunk,
                maximum,
            } => {
                let values = [current, chunk, maximum];
                if values.iter().any(|value| {
                    !value.is_finite()
                        || value.fract() != 0.0
                        || *value < 0.0
                        || *value > 9_007_199_254_740_991.0
                }) {
                    E::Failed {
                        error: "INVALID_LIMIT".into(),
                    }
                } else if current + chunk > maximum {
                    E::Failed {
                        error: "SIZE_LIMIT".into(),
                    }
                } else {
                    E::Size {
                        value: current + chunk,
                    }
                }
            }
            M::Watch { command } => {
                return Ok(self
                    .watchers
                    .step(command)
                    .into_iter()
                    .map(|effect| E::Watch { effect })
                    .collect());
            }
        };
        Ok(vec![effect])
    }

    fn save(&self) -> Self::State {
        CoreState {
            capacity: self.capacity,
            lines: self.lines.clone(),
            watchers: self.watchers.save(),
        }
    }
    fn restore(state: Self::State) -> Result<Self, Self::Error> {
        Ok(Self {
            capacity: state.capacity,
            lines: state.lines,
            watchers: crate::watch::Watchers::restore(state.watchers),
        })
    }
}

#[cfg(feature = "bindgen")]
crate::export_as!(Core, CoreInstance);
