use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tsify::Tsify;

#[derive(Debug, Serialize, Deserialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub struct HostPolicy {
    pub interval: f64,
    pub deadline: f64,
    pub budget: f64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Hosts {
    interval_ms: u64,
    deadline_ms: u64,
    memory_mb: u64,
    memory: BTreeMap<String, u64>,
}

#[derive(Deserialize)]
struct System {
    hosts: Hosts,
}

pub fn resolve(source: &str, name: &str) -> Result<HostPolicy, &'static str> {
    let system: System = toml::from_str(source).map_err(|_| "INVALID_HOSTS")?;
    let hosts = system.hosts;
    if hosts.interval_ms == 0
        || hosts.deadline_ms == 0
        || hosts.memory_mb == 0
        || hosts.memory.values().any(|memory| *memory == 0)
        || hosts
            .deadline_ms
            .checked_add(hosts.interval_ms)
            .is_none_or(|total| total > 5_000)
    {
        return Err("INVALID_HOSTS");
    }
    let memory = hosts
        .memory
        .get(name)
        .copied()
        .unwrap_or(hosts.memory_mb);
    Ok(HostPolicy {
        interval: hosts.interval_ms as f64,
        deadline: hosts.deadline_ms as f64,
        budget: memory as f64 * 1024.0 * 1024.0,
    })
}
