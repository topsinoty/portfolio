use crate::settings::{self, PICKER, PICKER_DEFAULTS, Source, WM, WM_DEFAULTS};
use crate::walk::{Next, Walk};
use crate::{
    Config, Direction, Effect, Message, PickerSettings, SearchEntry, Shortcut, State, WmSettings,
};
use std::collections::BTreeMap;
use topsi_core::Package;
use topsi_core::system::{Call, Reply};

enum Pending {
    Setting(usize),
    Walk { id: u32, slot: usize },
}

type Text = Result<Option<String>, String>;

pub struct Desktop {
    state: State,
    last: u32,
    pending: BTreeMap<u32, Pending>,
    texts: Vec<Option<Text>>,
    walks: BTreeMap<u32, Walk>,
}

fn defaults<T: serde::de::DeserializeOwned>(text: &str) -> Result<T, String> {
    toml::from_str(text).map_err(|error| error.to_string())
}

fn shortcut(key: &str, focused: Option<u32>) -> Vec<Effect> {
    use Shortcut::*;
    let toward = |direction| vec![FocusToward { direction }, FocusWindow];
    let actions = match key {
        "ArrowLeft" => toward(Direction::Left),
        "ArrowRight" => toward(Direction::Right),
        "ArrowUp" => toward(Direction::Up),
        "ArrowDown" => toward(Direction::Down),
        "Enter" => vec![OpenTerminal],
        " " => vec![Search],
        "q" | "Q" => focused.into_iter().map(|id| Close { id }).collect(),
        "1" => vec![SwitchWorkspace { workspace: 1 }, FocusPage],
        "2" => vec![SwitchWorkspace { workspace: 2 }, FocusWindow],
        _ => return vec![],
    };
    vec![Effect::Shortcut { actions }]
}

impl Desktop {
    fn paths(&self) -> [String; 4] {
        let home = &self.state.home;
        [
            "/etc/wm.toml".into(),
            format!("{home}/.config/wm.toml"),
            "/etc/picker.toml".into(),
            format!("{home}/.config/picker.toml"),
        ]
    }

    fn call(&mut self, pending: Pending, call: Call) -> Effect {
        self.last = self.last.wrapping_add(1);
        self.pending.insert(self.last, pending);
        Effect::Call {
            request: self.last,
            call,
        }
    }

    fn list(&mut self, id: u32, roots: &[String]) -> Vec<Effect> {
        roots
            .iter()
            .enumerate()
            .map(|(slot, path)| {
                self.call(
                    Pending::Walk { id, slot },
                    Call::List { path: path.clone() },
                )
            })
            .collect()
    }

    fn load(&mut self) -> Vec<Effect> {
        self.pending
            .retain(|_, pending| !matches!(pending, Pending::Setting(_)));
        self.texts = vec![None; 4];
        self.paths()
            .into_iter()
            .enumerate()
            .map(|(slot, path)| self.call(Pending::Setting(slot), Call::Read { path }))
            .collect()
    }

    fn settled(&mut self) -> Vec<Effect> {
        if self.texts.iter().any(Option::is_none) {
            return vec![];
        }
        let mut problems = Vec::new();
        let mut sources: Vec<Source> = Vec::new();
        for (path, text) in self.paths().into_iter().zip(self.texts.drain(..).flatten()) {
            match text {
                Ok(Some(text)) => sources.push(Source { path, text }),
                Ok(None) => {}
                Err(error) => problems.push(format!("{path}: {error}")),
            }
        }
        let (wm_sources, picker_sources): (Vec<_>, Vec<_>) = sources
            .into_iter()
            .partition(|source| source.path.ends_with("/wm.toml"));
        let (wm, problem) = settings::load(&wm_sources, &WM, WM_DEFAULTS, self.state.wm.clone());
        problems.extend(problem);
        let last = self.state.picker.clone();
        let (picker, problem) = settings::load(&picker_sources, &PICKER, PICKER_DEFAULTS, last);
        problems.extend(problem);
        self.state.wm = wm.clone();
        self.state.picker = picker.clone();
        vec![Effect::Settings {
            wm,
            picker,
            problems,
        }]
    }

    fn answer(&mut self, request: u32, result: Result<Reply, String>) -> Vec<Effect> {
        match self.pending.remove(&request) {
            Some(Pending::Setting(slot)) => {
                let text = match result {
                    Ok(Reply::Bytes(bytes)) => {
                        Ok(Some(String::from_utf8_lossy(&bytes).into_owned()))
                    }
                    Err(error) if error == "NOT_FOUND" || error == "IS_DIRECTORY" => Ok(None),
                    Err(error) => Err(error),
                    Ok(_) => Err("UNEXPECTED_REPLY".into()),
                };
                if let Some(entry) = self.texts.get_mut(slot) {
                    *entry = Some(text);
                }
                self.settled()
            }
            Some(Pending::Walk { id, slot }) => {
                let entries = match result {
                    Ok(Reply::Entries(entries)) => entries,
                    _ => vec![],
                };
                let next = self
                    .walks
                    .get_mut(&id)
                    .and_then(|walk| walk.fill(slot, entries));
                match next {
                    Some(Next::List(roots)) => self.list(id, &roots),
                    Some(Next::Done(paths)) => {
                        self.walks.remove(&id);
                        vec![Effect::Found { id, paths }]
                    }
                    None => vec![],
                }
            }
            None => vec![],
        }
    }
}

impl Package for Desktop {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = State;
    type Error = String;

    fn new(config: Config) -> Result<Self, String> {
        Self::restore(State {
            home: config.home,
            wm: defaults::<WmSettings>(WM_DEFAULTS)?,
            picker: defaults::<PickerSettings>(PICKER_DEFAULTS)?,
        })
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, String> {
        Ok(match message {
            Message::Load => self.load(),
            Message::Walk { id, roots } if roots.is_empty() => {
                vec![Effect::Found { id, paths: vec![] }]
            }
            Message::Walk { id, roots } => {
                self.walks.insert(id, Walk::new(roots.clone()));
                self.list(id, &roots)
            }
            Message::Shortcut {
                key,
                modified: true,
                repeat: false,
                focused,
            } => shortcut(&key, focused),
            Message::Shortcut { .. } => vec![],
            Message::Storage { backend, read_only } => vec![Effect::StorageText {
                text: if read_only {
                    format!("Storage {backend}, read only")
                } else if backend == "memory" {
                    "Memory only".into()
                } else {
                    format!("Storage {backend}")
                },
            }],
            Message::SearchEntries {
                apps,
                commands,
                files,
            } => {
                let mut entries = apps
                    .into_iter()
                    .map(|source| SearchEntry {
                        value: format!("app:{}", source.name),
                        label: source.name,
                        kind: "app".into(),
                        description: Some(source.description),
                    })
                    .collect::<Vec<_>>();
                entries.extend(commands.into_iter().map(|source| SearchEntry {
                    value: format!("command:{}", source.name),
                    label: source.name,
                    kind: "command".into(),
                    description: Some(source.description),
                }));
                entries.extend(files.into_iter().map(|path| SearchEntry {
                    value: format!("file:{path}"),
                    label: path,
                    kind: "file".into(),
                    description: None,
                }));
                vec![Effect::SearchEntries { entries }]
            }
            Message::Replied { request, reply } => self.answer(request, Ok(reply)),
            Message::Failed { request, error } => self.answer(request, Err(error)),
        })
    }

    fn save(&self) -> State {
        self.state.clone()
    }

    fn restore(state: State) -> Result<Self, String> {
        Ok(Self {
            state,
            last: 0,
            pending: BTreeMap::new(),
            texts: Vec::new(),
            walks: BTreeMap::new(),
        })
    }
}
