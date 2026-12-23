wit_bindgen::generate!({
    path: "../../os/share/interfaces/core@1.wit",
    world: "topsi:core/core-package",
    with: { "topsi:core/types@1.0.0": crate::wit::types },
    generate_all,
});

use crate::Package;
use crate::contract::{CoreConfig, CoreEffect, CoreMessage, CoreState};
use crate::package::Core;
use crate::wit::{count, size};
pub use exports::topsi::core::core as wit;

pub struct CorePackage(Core);

fn message(value: wit::Message) -> CoreMessage {
    use CoreMessage as M;
    use wit::Message as W;
    match value {
        W::Normalize(wit::Normalize { input, cwd }) => M::Normalize { input, cwd },
        W::IsFilePath(path) => M::IsFilePath { path },
        W::ExpandHome(wit::ExpandHome { path, home }) => M::ExpandHome { path, home },
        W::ParentOf(path) => M::ParentOf { path },
        W::NameOf(path) => M::NameOf { path },
        W::IsWithin(wit::IsWithin { path, root }) => M::IsWithin { path, root },
        W::ComparePaths(wit::Pair { left, right }) => M::ComparePaths { left, right },
        W::CompareNames(wit::Pair { left, right }) => M::CompareNames { left, right },
        W::Canonicalize(value) => M::Canonicalize { value },
        W::Terminal => M::Terminal,
        W::ControlKey(letter) => M::ControlKey { letter },
        W::IsDigits(value) => M::IsDigits { value },
        W::ContentType(path) => M::ContentType { path },
        W::FormatLog(wit::FormatLog { level, fields }) => M::FormatLog { level, fields },
        W::BufferWrite(wit::LogRecord { level, message }) => M::BufferWrite { level, message },
        W::BufferLines => M::BufferLines,
        W::CheckFingerprint(check) => M::CheckFingerprint {
            actual_hash: check.actual_hash,
            expected_hash: check.expected_hash,
            actual_size: check.actual_size,
            expected_size: check.expected_size,
        },
        W::CheckLimit(wit::CheckLimit {
            current,
            chunk,
            maximum,
        }) => M::CheckLimit {
            current,
            chunk,
            maximum,
        },
        W::Watch(command) => M::Watch {
            command: command.into(),
        },
    }
}

fn effect(value: CoreEffect) -> wit::Effect {
    use CoreEffect as E;
    use wit::Effect as W;
    match value {
        E::Path { value } => W::Path(value),
        E::Flag { value } => W::Flag(value),
        E::Compared { value } => W::Compared(value),
        E::Canonicalized { value } => W::Canonicalized(value),
        E::TerminalConstants { value } => W::TerminalConstants(wit::TerminalConstants {
            escape_code: value.escape_code,
            csi: value.csi,
            rubout: value.rubout,
            backspace_key: value.backspace_key,
            cursor_keys: wit::CursorKeys {
                up: value.cursor_keys.up,
                down: value.cursor_keys.down,
                right: value.cursor_keys.right,
                left: value.cursor_keys.left,
                home: value.cursor_keys.home,
                end: value.cursor_keys.end,
                forward_delete: value.cursor_keys.forward_delete,
            },
        }),
        E::LogRecord { level, message } => W::LogRecord(wit::LogRecord { level, message }),
        E::Lines { value } => W::Lines(value),
        E::Size { value } => W::Size(value),
        E::Failed { error } => W::Failed(error),
        E::Watch { effect } => W::Watch(effect.into()),
    }
}

impl Package for CorePackage {
    type Config = wit::Config;
    type Message = wit::Message;
    type Effect = wit::Effect;
    type State = wit::State;
    type Error = std::convert::Infallible;

    fn new(config: wit::Config) -> Result<Self, Self::Error> {
        Core::new(CoreConfig {
            capacity: config.capacity.map(size),
        })
        .map(Self)
    }

    fn step(&mut self, value: wit::Message) -> Result<Vec<wit::Effect>, Self::Error> {
        Ok(self
            .0
            .step(message(value))?
            .into_iter()
            .map(effect)
            .collect())
    }

    fn save(&self) -> wit::State {
        let state = self.0.save();
        wit::State {
            capacity: count(state.capacity),
            lines: state.lines,
            watchers: state.watchers.into_iter().map(Into::into).collect(),
        }
    }

    fn restore(state: wit::State) -> Result<Self, Self::Error> {
        Core::restore(CoreState {
            capacity: size(state.capacity),
            lines: state.lines,
            watchers: state.watchers.into_iter().map(Into::into).collect(),
        })
        .map(Self)
    }
}

crate::component!(CorePackage, exports::topsi::core::core);
