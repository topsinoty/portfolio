use crate::Package;
use crate::contract::{CoreEffect, CoreMessage, CoreState, CursorKeys, TerminalConstants};
use serde_json::Value;

pub struct Core {
    watchers: crate::watch::Watchers,
}

impl Package for Core {
    type Config = ();
    type Message = CoreMessage;
    type Effect = CoreEffect;
    type State = CoreState;
    type Error = std::convert::Infallible;

    fn new((): Self::Config) -> Result<Self, Self::Error> {
        Ok(Self {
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
            watchers: self.watchers.save(),
        }
    }
    fn restore(state: Self::State) -> Result<Self, Self::Error> {
        Ok(Self {
            watchers: crate::watch::Watchers::restore(state.watchers),
        })
    }
}
