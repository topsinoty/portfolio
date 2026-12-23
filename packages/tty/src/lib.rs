mod screen;
mod terminal;
mod transcript;

use topsi_core::Package;

wit_bindgen::generate!({
    path: "../../os/share/interfaces/tty@1.wit",
    world: "terminal",
    additional_derives: [PartialEq],
    generate_all,
});

pub use exports::topsi::tty::tty::{
    Cell, Config, Effect, Entry, Frame, Grid as SavedGrid, Key, Line, Message, Run, Size, State,
    TerminalState, TranscriptState, TtyMode,
};
use terminal::Screen;
use transcript::Transcript;

pub fn count(value: usize) -> u32 {
    u32::try_from(value).unwrap_or(u32::MAX)
}

pub fn size(value: u32) -> usize {
    usize::try_from(value).unwrap_or(usize::MAX)
}

enum Runtime {
    Terminal(Screen),
    Transcript(Transcript),
}

pub struct Terminal(Runtime);

impl Package for Terminal {
    type Config = Config;
    type Message = Message;
    type Effect = Effect;
    type State = State;
    type Error = &'static str;

    fn new(config: Config) -> Result<Self, Self::Error> {
        match config.kind {
            TtyMode::Terminal => Ok(Self(Runtime::Terminal(Screen::new(
                size(config.columns.ok_or("MISSING_COLUMNS")?),
                size(config.rows.ok_or("MISSING_ROWS")?),
            )))),
            TtyMode::Transcript => Ok(Self(Runtime::Transcript(Transcript::new()))),
        }
    }

    fn step(&mut self, message: Message) -> Result<Vec<Effect>, Self::Error> {
        match (&mut self.0, message) {
            (Runtime::Terminal(terminal), message) => terminal.step(message),
            (Runtime::Transcript(transcript), Message::Record(Entry { key, text })) => {
                transcript.record(key, text);
                Ok(vec![])
            }
            (Runtime::Transcript(transcript), Message::Replay(key)) => {
                Ok(vec![Effect::Replayed(transcript.replay(&key))])
            }
            (Runtime::Transcript(_), _) => Err("MESSAGE_MODE"),
        }
    }

    fn save(&self) -> State {
        match &self.0 {
            Runtime::Terminal(terminal) => State {
                terminal: Some(terminal.save()),
                transcript: None,
            },
            Runtime::Transcript(transcript) => State {
                terminal: None,
                transcript: Some(TranscriptState {
                    entries: transcript.save(),
                }),
            },
        }
    }

    fn restore(state: State) -> Result<Self, Self::Error> {
        match (state.terminal, state.transcript) {
            (Some(terminal), None) => Ok(Self(Runtime::Terminal(Screen::restore(terminal)))),
            (None, Some(transcript)) => Ok(Self(Runtime::Transcript(Transcript::restore(
                transcript.entries,
            )))),
            _ => Err("INVALID_STATE"),
        }
    }
}

topsi_core::component!(Terminal, exports::topsi::tty::tty);
