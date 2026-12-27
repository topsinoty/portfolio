use os_contracts::os::types::types::{Contract, Error, Reason, Snapshot, Terminal, Window};
use os_contracts::rejected;

/// Where a window opens and the directory its terminal starts in.
pub const ORIGIN: (i32, i32, u64, u64) = (32, 32, 640, 400);
pub const HOME: &str = "/home";

/// The desktop on first use.
pub fn empty() -> Snapshot {
    Snapshot {
        revision: String::new(),
        files_revision: String::new(),
        windows: Vec::new(),
        terminals: Vec::new(),
        focused: None,
    }
}

fn index(desk: &Snapshot, key: &str) -> Result<usize, Error> {
    desk.windows
        .iter()
        .position(|window| window.key == key)
        .ok_or_else(|| rejected(Reason::Missing))
}

/// A key no open window holds: one past the highest numbered key, so a closed top key may come back.
fn fresh(desk: &Snapshot) -> String {
    let next = desk
        .windows
        .iter()
        .filter_map(|window| window.key.strip_prefix('w')?.parse::<u64>().ok())
        .max()
        .map_or(1, |top| top + 1);
    format!("w{next}")
}

pub fn open(desk: &mut Snapshot, role: Contract, terminal: bool) -> String {
    let key = fresh(desk);
    let (x, y, width, height) = ORIGIN;
    desk.windows.push(Window {
        key: key.clone(),
        role,
        x,
        y,
        width,
        height,
        minimized: false,
    });
    if terminal {
        desk.terminals.push(Terminal {
            window_key: key.clone(),
            cwd: HOME.into(),
            transcript: String::new(),
            input: String::new(),
        });
    }
    desk.focused = Some(key.clone());
    key
}

pub fn place(
    desk: &mut Snapshot,
    key: &str,
    (x, y, width, height): (i32, i32, u64, u64),
) -> Result<(), Error> {
    if width == 0 || height == 0 {
        return Err(rejected(Reason::Invalid));
    }
    let at = index(desk, key)?;
    if let Some(window) = desk.windows.get_mut(at) {
        (window.x, window.y, window.width, window.height) = (x, y, width, height);
    }
    Ok(())
}

pub fn minimize(desk: &mut Snapshot, key: &str, minimized: bool) -> Result<(), Error> {
    let at = index(desk, key)?;
    if let Some(window) = desk.windows.get_mut(at) {
        window.minimized = minimized;
    }
    if minimized && desk.focused.as_deref() == Some(key) {
        desk.focused = None;
    }
    Ok(())
}

/// Stacking is window order, back to front, so focusing moves the window last.
pub fn focus(desk: &mut Snapshot, key: &str) -> Result<(), Error> {
    let mut window = desk.windows.remove(index(desk, key)?);
    window.minimized = false;
    desk.windows.push(window);
    desk.focused = Some(key.to_owned());
    Ok(())
}

pub fn close(desk: &mut Snapshot, key: &str) -> Result<(), Error> {
    desk.windows.remove(index(desk, key)?);
    desk.terminals.retain(|terminal| terminal.window_key != key);
    if desk.focused.as_deref() == Some(key) {
        desk.focused = None;
    }
    Ok(())
}

pub fn draft(desk: &mut Snapshot, key: &str, input: String) -> Result<(), Error> {
    let terminal = desk
        .terminals
        .iter_mut()
        .find(|terminal| terminal.window_key == key)
        .ok_or_else(|| rejected(Reason::Missing))?;
    terminal.input = input;
    Ok(())
}
