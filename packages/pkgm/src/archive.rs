use crate::validator::entry;
use serde_bytes::ByteBuf;
use std::collections::BTreeMap;
use std::io::{Cursor, Read, Write};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, DateTime, ZipArchive, ZipWriter};

pub const LIMIT: u64 = 32_000_000;
pub const DESCRIPTOR: &str = "package.toml";

pub type Files = Vec<(String, ByteBuf)>;

fn fail(error: impl ToString) -> String {
    format!("INVALID_ARCHIVE: {}", error.to_string())
}

pub fn pack(files: Files) -> Result<ByteBuf, String> {
    let sorted: BTreeMap<String, ByteBuf> = files.iter().cloned().collect();
    if sorted.len() != files.len() || !sorted.keys().all(|path| entry(path)) {
        return Err(fail("paths"));
    }
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .compression_level(Some(6))
        .last_modified_time(DateTime::default())
        .unix_permissions(0o644);
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    for (path, bytes) in sorted {
        writer.start_file(path, options).map_err(fail)?;
        writer.write_all(&bytes).map_err(fail)?;
    }
    writer
        .finish()
        .map(|cursor| cursor.into_inner().into())
        .map_err(fail)
}

pub fn unpack(bytes: &[u8]) -> Result<Files, String> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(fail)?;
    let mut files = BTreeMap::new();
    let mut total = 0u64;
    for index in 0..archive.len() {
        let file = archive.by_index(index).map_err(fail)?;
        if file.is_dir() {
            continue;
        }
        let path = file.name().to_string();
        if file.encrypted() || !file.is_file() || !entry(&path) {
            return Err(fail(path));
        }
        let mut content = Vec::new();
        file.take(LIMIT - total + 1)
            .read_to_end(&mut content)
            .map_err(fail)?;
        total += content.len() as u64;
        if total > LIMIT {
            return Err(fail("too large"));
        }
        if files.insert(path.clone(), ByteBuf::from(content)).is_some() {
            return Err(fail(path));
        }
    }
    if !files.contains_key(DESCRIPTOR) {
        return Err(fail(DESCRIPTOR));
    }
    Ok(files.into_iter().collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(path: &str, text: &str) -> (String, ByteBuf) {
        (path.into(), ByteBuf::from(text.as_bytes().to_vec()))
    }

    #[test]
    fn round_trip() {
        let files = vec![file("package.toml", "id = 'x'"), file("app/index.js", "1")];
        let packed = pack(files.clone()).unwrap();
        let reversed = pack(files.iter().rev().cloned().collect()).unwrap();
        assert_eq!(packed, reversed);
        let mut sorted = files;
        sorted.sort();
        assert_eq!(unpack(&packed).unwrap(), sorted);
    }

    #[test]
    fn refuses() {
        assert!(pack(vec![file("../x", "1")]).is_err());
        assert!(pack(vec![file("a", "1"), file("a", "2")]).is_err());
        assert!(unpack(&pack(vec![file("index.js", "1")]).unwrap()).is_err());
        assert!(unpack(b"not a zip").is_err());
        let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
        let options = SimpleFileOptions::default();
        for path in ["package.toml", "/etc/passwd"] {
            writer.start_file(path, options).unwrap();
        }
        assert!(unpack(&writer.finish().unwrap().into_inner()).is_err());
    }
}
