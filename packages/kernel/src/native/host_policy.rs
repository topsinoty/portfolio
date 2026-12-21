use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tsify::Tsify;

#[derive(Clone, Copy, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "lowercase")]
pub enum HostKind {
    Kernel,
    Program,
    Command,
}

#[derive(Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct HostPolicy {
    pub interval: f64,
    pub deadline: f64,
    pub budget: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[tsify(optional)]
    pub pool: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Hosts {
    interval_ms: u64,
    deadline_ms: u64,
    memory_mb: u64,
    pool: String,
    program_pool: String,
    memory: BTreeMap<String, u64>,
    placement: BTreeMap<String, Placement>,
}

#[derive(Deserialize)]
struct System {
    hosts: Hosts,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Placement {
    Own,
    Pool,
}

pub fn resolve(source: &str, kind: HostKind, name: &str) -> Result<HostPolicy, &'static str> {
    let system: System = toml::from_str(source).map_err(|_| "INVALID_HOSTS")?;
    let hosts = system.hosts;
    if hosts.interval_ms == 0
        || hosts.deadline_ms == 0
        || hosts.memory_mb == 0
        || hosts.pool.is_empty()
        || hosts.program_pool.is_empty()
        || hosts.memory.values().any(|memory| *memory == 0)
        || hosts
            .deadline_ms
            .checked_add(hosts.interval_ms)
            .is_none_or(|total| total > 5_000)
    {
        return Err("INVALID_HOSTS");
    }
    let pool = match kind {
        HostKind::Kernel => None,
        HostKind::Program if matches!(hosts.placement.get(name), Some(Placement::Own)) => None,
        HostKind::Program => Some(hosts.program_pool),
        HostKind::Command if matches!(hosts.placement.get(name), Some(Placement::Own)) => None,
        HostKind::Command => Some(hosts.pool),
    };
    let memory_key = pool.as_deref().unwrap_or(name);
    let memory = hosts
        .memory
        .get(memory_key)
        .copied()
        .unwrap_or(hosts.memory_mb);
    Ok(HostPolicy {
        interval: hosts.interval_ms as f64,
        deadline: hosts.deadline_ms as f64,
        budget: memory as f64 * 1024.0 * 1024.0,
        pool,
    })
}

#[cfg(test)]
mod tests {
    use super::{HostKind, resolve};

    const SOURCE: &str = r#"
        [limits]
        apps_memory = '512MB'

        [hosts]
        interval_ms = 750
        deadline_ms = 3500
        memory_mb = 128
        pool = 'commands'
        program_pool = 'programs'

        [hosts.memory]
        kernel = 192
        programs = 256

        [hosts.placement]
        build = 'own'
    "#;

    #[test]
    fn resolves_shared_and_dedicated_memory_and_pool_rules() {
        let kernel = resolve(SOURCE, HostKind::Kernel, "kernel").unwrap();
        let shared = resolve(SOURCE, HostKind::Program, "editor").unwrap();
        let dedicated = resolve(SOURCE, HostKind::Program, "build").unwrap();
        assert_eq!(kernel.budget, 192.0 * 1024.0 * 1024.0);
        assert_eq!(shared.pool.as_deref(), Some("programs"));
        assert_eq!(shared.budget, 256.0 * 1024.0 * 1024.0);
        assert!(dedicated.pool.is_none());
    }

    #[test]
    fn rejects_invalid_host_limits() {
        assert_eq!(
            resolve("interval_ms = 0", HostKind::Kernel, "kernel").unwrap_err(),
            "INVALID_HOSTS"
        );
    }
}
