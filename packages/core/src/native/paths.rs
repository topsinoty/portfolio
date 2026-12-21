pub fn parent(path: &str) -> &str {
    match path.rsplit_once('/') {
        Some(("", _)) | None => "/",
        Some((parent, _)) => parent,
    }
}

pub fn within(path: &str, root: &str) -> bool {
    path == root
        || path
            .strip_prefix(root)
            .is_some_and(|tail| tail.starts_with('/'))
}

pub fn normalize(input: &str) -> Result<String, &'static str> {
    if !input.starts_with('/')
        || input.encode_utf16().count() > 4096
        || input.chars().any(|c| c < ' ' || c == '\\' || c == '\u{7f}')
    {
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
