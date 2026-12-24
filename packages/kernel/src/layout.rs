use serde::{Deserialize, Serialize};
use topsi_core::paths::{expand_home, normalize};

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutConfig {
    pub root: String,
    pub config_dir: String,
    pub state_dir: String,
    pub apps_dir: String,
    pub user: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layout {
    pub root: String,
    pub config_dir: String,
    pub state_dir: String,
    pub apps_dir: String,
    pub user_home: String,
}

impl Layout {
    pub fn place(&self, name: &str) -> Option<&String> {
        match name {
            "ROOT" => Some(&self.root),
            "CONFIG_DIR" => Some(&self.config_dir),
            "STATE_DIR" => Some(&self.state_dir),
            "APPS_DIR" => Some(&self.apps_dir),
            "USER_HOME" => Some(&self.user_home),
            _ => None,
        }
    }

    pub fn scope(&self, grant: &str) -> String {
        let (head, rest) = grant.split_once('/').unwrap_or((grant, ""));
        match self.place(head) {
            Some(place) if rest.is_empty() => place.clone(),
            Some(place) => format!("{place}/{rest}"),
            None if head == "~" => format!("{}{}", self.user_home, grant.trim_start_matches('~')),
            None => grant.into(),
        }
    }
}

impl LayoutConfig {
    pub fn resolve(self) -> Result<Layout, &'static str> {
        if self.user.is_empty() || self.user.contains('/') {
            return Err("INVALID_USER");
        }
        let root = normalize(&self.root)?;
        let user_home = normalize(&format!(
            "{}/home/{}",
            root.trim_end_matches('/'),
            self.user
        ))?;
        let place = |path: &str| normalize(&expand_home(path, &user_home));
        Ok(Layout {
            config_dir: place(&self.config_dir)?,
            state_dir: place(&self.state_dir)?,
            apps_dir: place(&self.apps_dir)?,
            root,
            user_home,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::LayoutConfig;

    fn config(user: &str) -> LayoutConfig {
        LayoutConfig {
            root: "/".into(),
            config_dir: "~/.config".into(),
            state_dir: "~/.local/state".into(),
            apps_dir: "/var/apps".into(),
            user: user.into(),
        }
    }

    #[test]
    fn layout_places_follow_the_user() {
        let layout = config("ada")
            .resolve()
            .unwrap_or_else(|error| panic!("{error}"));
        assert_eq!(layout.user_home, "/home/ada");
        assert_eq!(layout.config_dir, "/home/ada/.config");
        assert_eq!(layout.state_dir, "/home/ada/.local/state");
        assert_eq!(layout.apps_dir, "/var/apps");
        assert_eq!(
            layout.place("APPS_DIR").map(String::as_str),
            Some("/var/apps")
        );
        assert!(layout.place("/var").is_none());
        assert_eq!(layout.scope("STATE_DIR"), "/home/ada/.local/state");
        assert_eq!(
            layout.scope("STATE_DIR/history"),
            "/home/ada/.local/state/history"
        );
        assert_eq!(layout.scope("~"), "/home/ada");
        assert_eq!(layout.scope("~/notes"), "/home/ada/notes");
        assert_eq!(layout.scope("/etc"), "/etc");
        assert_eq!(layout.scope("NOPE/x"), "NOPE/x");
        assert!(config("").resolve().is_err());
        assert!(config("a/b").resolve().is_err());
    }
}
