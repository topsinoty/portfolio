pub fn content_type(path: &str) -> &'static str {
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

pub fn compare_paths(left: &str, right: &str) -> i32 {
    for (a, b) in left.bytes().zip(right.bytes()) {
        let difference = i32::from(a) - i32::from(b);
        if difference != 0 {
            return difference;
        }
    }
    left.len() as i32 - right.len() as i32
}
