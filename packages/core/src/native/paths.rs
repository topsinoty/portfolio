pub fn parent(path: &str) -> &str {
    match path.rsplit_once('/') {
        Some(("", _)) | None => "/",
        Some((parent, _)) => parent,
    }
}

pub fn within(path: &str, root: &str) -> bool {
    root == "/"
        || path == root
        || path
            .strip_prefix(root)
            .is_some_and(|tail| tail.starts_with('/'))
}

pub fn compare_paths(left: &str, right: &str) -> i32 {
    for (a, b) in left.bytes().zip(right.bytes()) {
        let difference = i32::from(a) - i32::from(b);
        if difference != 0 {
            return difference;
        }
    }
    left.len() as i32 - right.len() as i32
}

pub fn compare_names(left: &str, right: &str) -> i32 {
    let left_key = left.trim_start_matches('.').to_lowercase();
    let right_key = right.trim_start_matches('.').to_lowercase();
    let order = compare_paths(&left_key, &right_key);
    if order == 0 {
        compare_paths(left, right)
    } else {
        order
    }
}

pub fn name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

pub fn file_path(path: &str) -> bool {
    path.starts_with('/')
        && safe(path)
        && !path.contains(['%', '?', '#'])
        && path[1..]
            .split('/')
            .all(|part| !part.is_empty() && part != "." && part != "..")
}

fn safe(path: &str) -> bool {
    path.encode_utf16().count() <= 4096
        && !path
            .chars()
            .any(|character| character < ' ' || character == '\\' || character == '\u{7f}')
}

pub fn normalize(input: &str) -> Result<String, &'static str> {
    if !input.starts_with('/') || !safe(input) {
        return Err("INVALID_PATH");
    }
    let mut parts = Vec::new();
    for part in input.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop().ok_or("INVALID_PATH")?;
            }
            _ => parts.push(part),
        }
    }
    Ok(format!("/{}", parts.join("/")))
}

pub fn expand_home(path: &str, home: &str) -> String {
    match path.strip_prefix('~') {
        Some(rest) if rest.is_empty() || rest.starts_with('/') => format!("{home}{rest}"),
        _ => path.into(),
    }
}

pub fn absolute(path: &str, cwd: &str) -> Result<String, &'static str> {
    match path {
        "" => Err("INVALID_PATH"),
        _ if path.starts_with('/') => normalize(path),
        _ => normalize(&format!("{cwd}/{path}")),
    }
}

pub fn resolve(path: &str, cwd: &str, home: &str) -> Result<String, &'static str> {
    absolute(&expand_home(path, home), cwd)
}

#[cfg(test)]
mod tests {
    use super::{compare_names, within};

    #[test]
    fn root_contains_every_absolute_path() {
        assert!(within("/etc/os.toml", "/"));
        assert!(within("/", "/"));
    }

    #[test]
    fn names_sort_without_leading_dots_then_by_original_spelling() {
        assert!(compare_names(".alpha", ".Bravo") < 0);
        assert!(compare_names("alpha", "Alpha") > 0);
    }
}
