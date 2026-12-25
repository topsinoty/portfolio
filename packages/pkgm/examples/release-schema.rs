use std::io::Write;
use topsi_pkgm::metadata::Release;

fn main() -> std::io::Result<()> {
    let schema = schemars::schema_for!(Release);
    let text = serde_json::to_string_pretty(&schema).map_err(std::io::Error::other)?;
    writeln!(std::io::stdout(), "{text}")
}
