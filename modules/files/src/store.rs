use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use os_contracts::os::types::types::{Error, Reason};
use os_contracts::rejected;
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};

use crate::tree::{Node, Tree, resolve};

/// The stored form: a JSON object from path to null for a directory or base64 for a file, in path order.
pub fn encode(tree: &Tree) -> Vec<u8> {
    let nodes: Map<String, Value> = tree
        .nodes
        .iter()
        .map(|(path, node)| {
            let value = match node {
                Node::Directory => Value::Null,
                Node::File(data) => Value::String(STANDARD.encode(data)),
            };
            (path.clone(), value)
        })
        .collect();
    Value::Object(nodes).to_string().into_bytes()
}

/// S08: a stored tree is exposed only if every path is canonical and every node sits in a directory.
pub fn decode(bytes: &[u8]) -> Result<Tree, Error> {
    let invalid = || rejected(Reason::Invalid);
    let Ok(Value::Object(entries)) = serde_json::from_slice::<Value>(bytes) else {
        return Err(invalid());
    };
    let mut tree = Tree {
        nodes: Default::default(),
    };
    for (path, value) in entries {
        let node = match value {
            Value::Null => Node::Directory,
            Value::String(text) => Node::File(STANDARD.decode(text).map_err(|_| invalid())?),
            _ => return Err(invalid()),
        };
        if resolve("/", &path)? != path {
            return Err(invalid());
        }
        tree.nodes.insert(path, node);
    }
    let whole = tree.directory("/").is_ok()
        && tree
            .nodes
            .keys()
            .filter(|path| path.as_str() != "/")
            .all(|path| {
                let parent = path
                    .rsplit_once('/')
                    .map(|(head, _)| if head.is_empty() { "/" } else { head })
                    .unwrap_or("/");
                tree.directory(parent).is_ok()
            });
    if whole { Ok(tree) } else { Err(invalid()) }
}

/// A revision is named by the pin of its stored bytes, so equal trees share one revision.
pub fn revision(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    format!(
        "sha256:{}",
        digest
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>()
    )
}

/// S08: a revision is exposed only if its stored bytes still carry its pin and form a whole tree.
pub fn retained(bytes: &[u8], id: &str) -> Result<Tree, Error> {
    if revision(bytes) == id {
        decode(bytes)
    } else {
        Err(rejected(Reason::Invalid))
    }
}
