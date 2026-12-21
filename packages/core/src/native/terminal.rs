pub const ESCAPE: char = '\u{1b}';
pub const RUBOUT: char = '\u{7f}';
pub const UP: &str = "\u{1b}[A";
pub const DOWN: &str = "\u{1b}[B";
pub const RIGHT: &str = "\u{1b}[C";
pub const LEFT: &str = "\u{1b}[D";
pub const HOME: &str = "\u{1b}[H";
pub const END: &str = "\u{1b}[F";
pub const FORWARD_DELETE: &str = "\u{1b}[3~";

pub fn control_key(letter: char) -> char {
    u32::from(letter.to_ascii_lowercase())
        .checked_sub(96)
        .and_then(char::from_u32)
        .unwrap_or(letter)
}
