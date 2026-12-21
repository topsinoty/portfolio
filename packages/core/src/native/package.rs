use crate::Package;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tsify::Tsify;

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct CoreConfig {
    #[serde(default)]
    #[tsify(optional)]
    capacity: Option<usize>,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum CoreMessage {
    Normalize {
        input: String,
        cwd: String,
    },
    IsFilePath {
        path: String,
    },
    ExpandHome {
        path: String,
        home: String,
    },
    ParentOf {
        path: String,
    },
    NameOf {
        path: String,
    },
    IsWithin {
        path: String,
        root: String,
    },
    ComparePaths {
        left: String,
        right: String,
    },
    Canonicalize {
        value: String,
    },
    Terminal,
    ControlKey {
        letter: String,
    },
    IsDigits {
        value: String,
    },
    ContentType {
        path: String,
    },
    FormatLog {
        level: String,
        fields: Vec<String>,
    },
    BufferWrite {
        level: String,
        message: String,
    },
    BufferLines,
    CheckFingerprint {
        #[serde(rename = "actualHash")]
        actual_hash: String,
        #[serde(rename = "expectedHash")]
        expected_hash: String,
        #[serde(rename = "actualSize")]
        actual_size: f64,
        #[serde(rename = "expectedSize")]
        expected_size: f64,
    },
    CheckLimit {
        current: f64,
        chunk: f64,
        maximum: f64,
    },
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum CoreEffect {
    Path { value: String },
    Flag { value: bool },
    Compared { value: i32 },
    Canonicalized { value: String },
    TerminalConstants { value: Box<TerminalConstants> },
    LogRecord { level: String, message: String },
    Lines { value: Vec<String> },
    Size { value: f64 },
    Failed { error: String },
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct TerminalConstants {
    escape_code: String,
    csi: String,
    rubout: String,
    backspace_key: String,
    cursor_keys: CursorKeys,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct CursorKeys {
    up: String,
    down: String,
    right: String,
    left: String,
    home: String,
    end: String,
    forward_delete: String,
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct CoreState {
    capacity: usize,
    lines: Vec<String>,
}

pub struct Core {
    capacity: usize,
    lines: Vec<String>,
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
        })
    }

    fn step(&mut self, message: Self::Message) -> Result<Vec<Self::Effect>, Self::Error> {
        use crate::paths;
        use CoreEffect as E;
        use CoreMessage as M;
        let effect = match message {
            M::Normalize { input, cwd } => paths::absolute(&input, &cwd).map_or_else(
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
                value: compare_paths(&left, &right),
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
                value: content_type(&path).into(),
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
        };
        Ok(vec![effect])
    }

    fn save(&self) -> Self::State {
        CoreState {
            capacity: self.capacity,
            lines: self.lines.clone(),
        }
    }
    fn restore(state: Self::State) -> Result<Self, Self::Error> {
        Ok(Self {
            capacity: state.capacity,
            lines: state.lines,
        })
    }
}

fn content_type(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "woff2" => "font/woff2",
        "xml" => "application/xml",
        "ts" | "toml" | "md" | "liquid" | "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn compare_paths(left: &str, right: &str) -> i32 {
    for (a, b) in left.bytes().zip(right.bytes()) {
        let difference = i32::from(a) - i32::from(b);
        if difference != 0 {
            return difference;
        }
    }
    left.len() as i32 - right.len() as i32
}

crate::export_as!(Core, CoreInstance);
