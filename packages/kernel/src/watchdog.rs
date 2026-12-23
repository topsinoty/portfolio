use serde::Deserialize;
use std::collections::BTreeMap;
use topsi_core::WatchPolicy;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Watchdog {
    interval_ms: u64,
    deadline_ms: u64,
    memory_mb: u64,
    memory: BTreeMap<String, u64>,
}

pub fn resolve(source: &str, name: &str) -> Result<WatchPolicy, &'static str> {
    let watchdog: Watchdog = toml::from_str(source).map_err(|_| "INVALID_WATCHDOG")?;
    if watchdog.interval_ms == 0
        || watchdog.deadline_ms == 0
        || watchdog.memory_mb == 0
        || watchdog.memory.values().any(|memory| *memory == 0)
        || watchdog
            .deadline_ms
            .checked_add(watchdog.interval_ms)
            .is_none_or(|total| total > 5_000)
    {
        return Err("INVALID_WATCHDOG");
    }
    let memory = watchdog
        .memory
        .get(name)
        .copied()
        .unwrap_or(watchdog.memory_mb);
    Ok(WatchPolicy {
        interval: watchdog.interval_ms as f64,
        deadline: watchdog.deadline_ms as f64,
        budget: memory as f64 * 1024.0 * 1024.0,
    })
}
