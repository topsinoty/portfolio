use os_contracts::os::types::types::{Error, Reason, Snapshot, Terminal};
use os_contracts::{name, rejected};

fn terminal<'a>(desk: &'a mut Snapshot, key: &str) -> Option<&'a mut Terminal> {
    desk.terminals
        .iter_mut()
        .find(|terminal| terminal.window_key == key)
}

/// The draft a window's terminal submits, or MISSING when the window has no terminal.
pub fn draft(desk: &mut Snapshot, key: &str) -> Result<String, Error> {
    terminal(desk, key)
        .map(|found| found.input.clone())
        .ok_or_else(|| rejected(Reason::Missing))
}

/// The command's words in order: the arguments Program Run receives.
pub fn arguments(line: &str) -> Vec<String> {
    line.split_whitespace().map(str::to_owned).collect()
}

fn status(outcome: &Result<i32, Error>) -> String {
    match outcome {
        Ok(code) => format!("exit {code}"),
        Err(Error::Rejected(found)) => format!("refused {}", name(&found.reason)),
        Err(Error::Interrupted(found)) => format!("interrupted {}", name(&found.outcome)),
    }
}

/// Append the command and how it ended to the transcript and clear the draft. A window closed meanwhile keeps nothing.
pub fn finish(desk: &mut Snapshot, key: &str, line: &str, outcome: &Result<i32, Error>) {
    if let Some(found) = terminal(desk, key) {
        found
            .transcript
            .push_str(&format!("$ {line}\n{}\n", status(outcome)));
        found.input.clear();
    }
}
