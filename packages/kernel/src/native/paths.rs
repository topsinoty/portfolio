use crate::{DENIED, Machine};
use wasm_bindgen::prelude::*;

const GENERATED: [&str; 4] = ["/proc", "/sys", "/dev", "/var/log"];

fn within(path: &str, root: &str) -> bool {
    root == "/"
        || path == root
        || path
            .strip_prefix(root)
            .is_some_and(|tail| tail.starts_with('/'))
}

fn generated(path: &str) -> bool {
    GENERATED.iter().any(|root| within(path, root))
}

impl Machine {
    fn allows(&self, pid: u32, path: &str, write: bool) -> bool {
        let Ok(task) = self.processes.live(pid) else {
            return false;
        };
        let grants = &task.grants;
        let roots = if write { &grants.write } else { &grants.read };
        roots.iter().any(|root| {
            if root == "~" || root.starts_with("~/") {
                within(path, &format!("{}{}", self.home, &root[1..]))
            } else {
                within(path, root)
            }
        })
    }

    fn mounted(&self, path: &str) -> Option<&String> {
        self.mounts
            .iter()
            .filter(|root| within(path, root))
            .max_by_key(|root| root.len())
    }
}

#[wasm_bindgen]
impl Machine {
    pub fn generated(&self) -> Vec<String> {
        GENERATED.map(String::from).into()
    }

    pub fn mount(&mut self, path: String) -> Result<(), JsError> {
        self.available()?;
        if generated(&path)
            || GENERATED.iter().any(|item| within(item, &path))
            || !self.mounts.insert(path)
        {
            return Err(JsError::new("CONFLICT"));
        }
        Ok(())
    }

    pub fn visible(&self, pid: u32, path: &str) -> bool {
        !generated(path) && self.mounted(path).is_none() && self.allows(pid, path, false)
    }

    pub fn resolve(&self, pid: u32, path: &str, write: bool) -> Result<String, JsError> {
        self.processes.live(pid).map_err(JsError::new)?;
        if !self.allows(pid, path, write) {
            return Err(JsError::new(DENIED));
        }
        if write
            && (generated(path)
                || within(&self.home, path)
                || within("/usr/src", path)
                || GENERATED.iter().any(|root| within(root, path))
                || self.mounts.iter().any(|root| within(root, path)))
        {
            return Err(JsError::new("READ_ONLY"));
        }
        if generated(path) {
            return Ok("kernel".to_string());
        }
        Ok(self.mounted(path).cloned().unwrap_or_default())
    }
}
