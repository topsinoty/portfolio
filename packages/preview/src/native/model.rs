use serde::{Deserialize, Serialize};
use serde_bytes::ByteBuf;
use std::collections::BTreeMap;
use tsify::Tsify;

const IDLE_LIMIT: u64 = 30 * 60 * 1000;
pub(crate) const MAXIMUM_BYTES: usize = 64 * 1024 * 1024;

#[derive(Clone, Debug, Serialize, Deserialize, Tsify)]
pub struct Session {
    pub generation: u64,
    pub seen: u64,
}

#[derive(Serialize, Deserialize, Tsify)]
pub struct Config {}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum HostAsset {
    Page,
    Host,
    Sw,
    Missing,
}

#[derive(Serialize, Deserialize, Tsify)]
#[tsify(hashmap_as_object)]
pub struct State {
    pub sessions: BTreeMap<String, Session>,
}

#[derive(Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum Message {
    Deliver {
        session: String,
        generation: u64,
        #[tsify(type = "Array<[string, Uint8Array]>")]
        files: Vec<(String, ByteBuf)>,
        now: u64,
    },
    Read {
        pathname: String,
        now: u64,
    },
    Address {
        pathname: String,
    },
    Discard {
        session: String,
    },
    Sweep {
        now: u64,
    },
    Base {
        session: String,
        generation: u64,
    },
    Headers {
        site: String,
    },
    Host {
        site: String,
        pathname: String,
    },
    LinkPolicy,
}

#[derive(Serialize, Deserialize, Tsify)]
#[tsify(hashmap_as_object)]
#[serde(rename_all = "camelCase")]
pub enum Effect {
    Put {
        key: String,
        #[tsify(type = "Uint8Array")]
        bytes: ByteBuf,
    },
    Get {
        key: String,
    },
    Drop {
        prefix: String,
    },
    Save {
        sessions: BTreeMap<String, Session>,
    },
    Stored {
        generation: u64,
    },
    Refused {
        reason: String,
    },
    Discarded,
    Missing,
    Address {
        session: String,
        generation: u64,
        path: String,
    },
    Base {
        path: String,
    },
    Headers {
        headers: BTreeMap<String, String>,
    },
    Host {
        asset: HostAsset,
        status: u16,
        headers: BTreeMap<String, String>,
        body: String,
    },
    LinkPolicy {
        remove_attributes: Vec<String>,
    },
}

pub(crate) fn session_id(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(index, byte)| {
            if matches!(index, 8 | 13 | 18 | 23) {
                byte == b'-'
            } else if index == 14 {
                matches!(byte, b'1'..=b'8')
            } else if index == 19 {
                matches!(byte.to_ascii_lowercase(), b'8' | b'9' | b'a' | b'b')
            } else {
                byte.is_ascii_hexdigit()
            }
        })
}

pub(crate) fn file_path(path: &str) -> bool {
    path.starts_with('/')
        && path.encode_utf16().count() <= 4096
        && !path.contains('\\')
        && !path
            .chars()
            .any(|character| character < ' ' || character == '\u{7f}')
        && !path
            .chars()
            .any(|character| matches!(character, '%' | '?' | '#'))
        && path
            .split('/')
            .skip(1)
            .all(|part| !matches!(part, "" | "." | ".."))
}

pub(crate) fn prefix(session: &str) -> String {
    format!("/s/{session}/")
}

pub(crate) fn base(session: &str, generation: u64) -> String {
    format!("{}{generation}", prefix(session))
}

pub(crate) fn expired(sessions: &BTreeMap<String, Session>, now: u64) -> Vec<String> {
    sessions
        .iter()
        .filter(|(_, state)| now.saturating_sub(state.seen) > IDLE_LIMIT)
        .map(|(id, _)| id.clone())
        .collect()
}

pub(crate) fn parse_address(pathname: &str) -> Option<(String, u64, String)> {
    let mut parts = pathname.split('/');
    if !parts.next()?.is_empty() || parts.next()? != "s" {
        return None;
    }
    let session = parts.next()?;
    let generation = parts.next()?.parse::<u64>().ok()?;
    let rest = parts.collect::<Vec<_>>().join("/");
    let path = if rest.is_empty() {
        "/index.html".to_owned()
    } else if rest.ends_with('/') {
        format!("/{rest}index.html")
    } else {
        format!("/{rest}")
    };
    (session_id(session) && generation > 0 && file_path(&path))
        .then(|| (session.to_owned(), generation, path))
}

#[cfg(test)]
mod tests {
    use super::{file_path, parse_address, session_id};

    #[test]
    fn addresses_require_a_valid_session_generation_and_file_path() {
        let session = "6f1c2f0e-8c1b-4d0b-9a4e-2f1d3c4b5a69";
        assert_eq!(
            parse_address(&format!("/s/{session}/2/")),
            Some((session.into(), 2, "/index.html".into()))
        );
        assert!(parse_address(&format!("/s/{session}/0/index.html")).is_none());
        assert!(parse_address("/s/not-a-session/1/index.html").is_none());
        assert!(parse_address(&format!("/s/{session}/1/../secret")).is_none());
    }

    #[test]
    fn file_paths_are_canonical_and_safe() {
        assert!(file_path("/pages/index.html"));
        assert!(!file_path("/pages/../secret"));
        assert!(!file_path("/pages/a?b"));
        assert!(!session_id("6f1c2f0e-8c1b-4d0b-0a4e-2f1d3c4b5a69"));
    }
}
