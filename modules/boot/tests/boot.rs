use os_boot::Controller;
use os_boot::config::{CATALOG, POLICY, PROFILE};
use os_contracts::os::types::types::{Choice, Contract, Manifest, Plan};
use os_kernel::Error;

mod support;
use support::Fake;

fn reason<T: std::fmt::Debug>(result: Result<T, Error>) -> String {
    match result {
        Err(Error::Rejected(rejected)) => format!("{:?}", rejected.reason)
            .rsplit("::")
            .next()
            .unwrap_or_default()
            .to_owned(),
        other => format!("{other:?}"),
    }
}

fn controller() -> Controller {
    Controller::new(PROFILE, POLICY, CATALOG).unwrap_or_else(|_| std::process::abort())
}

fn empty() -> Plan {
    Plan {
        profile: "browser-component".into(),
        roles: vec![],
        choices: vec![],
        seeds: vec![],
        policy: "desktop".into(),
    }
}

#[test]
fn f02_the_core_boots_and_shuts_down_with_no_seeds_and_no_roles() {
    let (mut controller, mut platform) = (controller(), Fake::default());
    let epoch = controller
        .start(&empty(), &mut platform)
        .unwrap_or_default();
    assert!(epoch.starts_with("epoch-"));
    assert_eq!(controller.shutdown(&epoch, &mut platform), Ok(()));
    assert_eq!(platform.domains, 0);
}

#[test]
fn f06_a_profile_missing_a_mandatory_bound_fails_closed() {
    let broken = PROFILE.replace("interrupt-ticks = 50", "");
    assert_eq!(
        reason(Controller::new(&broken, POLICY, CATALOG).map(|_| ())),
        "Unsupported"
    );
    let (mut controller, mut platform) = (
        controller(),
        Fake {
            interrupt_ticks: 500,
            ..Fake::default()
        },
    );
    assert_eq!(
        reason(controller.start(&empty(), &mut platform)),
        "Unsupported"
    );
}

#[test]
fn b01_b07_a_second_start_conflicts_and_a_stale_epoch_is_closed() {
    let (mut controller, mut platform) = (controller(), Fake::default());
    let epoch = controller
        .start(&empty(), &mut platform)
        .unwrap_or_default();
    assert_eq!(
        reason(controller.start(&empty(), &mut platform)),
        "Conflict"
    );
    assert_eq!(controller.shutdown(&epoch, &mut platform), Ok(()));
    assert_eq!(reason(controller.shutdown(&epoch, &mut platform)), "Closed");
    let next = controller
        .start(&empty(), &mut platform)
        .unwrap_or_default();
    assert_ne!(next, epoch);
}

#[test]
fn b02_b06_an_unrelated_choice_prevents_startup_and_leaves_nothing_running() {
    let (mut controller, mut platform) = (controller(), Fake::default());
    let role = Contract {
        service: "os.files#Files".into(),
        version: "0.4.0".into(),
        pin: "sha256:none".into(),
    };
    let plan = Plan {
        choices: vec![Choice {
            role: role.clone(),
            artifact: "sha256:unrelated".into(),
        }],
        roles: vec![role],
        ..empty()
    };
    assert_eq!(reason(controller.start(&plan, &mut platform)), "Invalid");
    assert_eq!(platform.domains, 0);
    assert!(controller.epoch.is_none());
    assert!(controller.start(&empty(), &mut platform).is_ok());
}

#[test]
fn b02_a_policy_naming_a_facility_the_platform_lacks_prevents_startup() {
    let (mut controller, mut platform) = (controller(), Fake::default());
    controller
        .policy
        .facilities
        .insert(("os.missing#Screen".into(), "os.display#Display".into()));
    assert_eq!(
        reason(controller.start(&empty(), &mut platform)),
        "Unsupported"
    );
}

#[test]
fn d02_deliver_reaches_only_a_live_display_manager_and_never_opens_the_desktop() {
    let (mut controller, mut platform) = (controller(), Fake::default());
    assert_eq!(
        reason(controller.deliver("Focus", b"{}", &mut platform)),
        "Closed"
    );
    assert!(controller.start(&empty(), &mut platform).is_ok());
    assert_eq!(
        reason(controller.deliver("OpenDesktop", b"{}", &mut platform)),
        "Invalid"
    );
    assert_eq!(
        reason(controller.deliver("Focus", b"[1]", &mut platform)),
        "Invalid"
    );
    assert_eq!(
        reason(controller.deliver("Focus", b"{}", &mut platform)),
        "Missing"
    );
}

#[test]
fn p01_every_weaker_advertised_guarantee_prevents_startup() {
    let weakenings: [fn(&mut os_kernel::Bounds); 7] = [
        |bounds| bounds.ticks_per_second = 999,
        |bounds| bounds.interrupt_ticks = 51,
        |bounds| bounds.transition_ticks = 5001,
        |bounds| bounds.max_payload_bytes -= 1,
        |bounds| bounds.limits.memory_bytes -= 1,
        |bounds| bounds.limits.threads -= 1,
        |bounds| bounds.limits.outstanding_calls -= 1,
    ];
    for (index, weaken) in weakenings.into_iter().enumerate() {
        let (mut controller, mut platform) = (
            controller(),
            Fake {
                weaken: Some(weaken),
                ..Fake::default()
            },
        );
        assert_eq!(
            reason(controller.start(&empty(), &mut platform)),
            "Unsupported",
            "weakening {index}"
        );
        assert_eq!(platform.domains, 0);
    }
    let mut other = empty();
    other.profile = "another-profile".into();
    assert_eq!(
        reason(controller().start(&other, &mut Fake::default())),
        "Unsupported"
    );
}

#[test]
fn p02_a_deadline_past_the_last_tick_is_refused_before_any_call_is_scheduled() {
    let (mut controller, mut platform) = (controller(), Fake::default());
    assert!(controller.start(&empty(), &mut platform).is_ok());
    let role = Contract {
        service: "os.files#Files".into(),
        version: "0.4.0".into(),
        pin: "sha256:0".into(),
    };
    let input = serde_json::json!({});
    assert_eq!(
        reason(controller.call(&role, "Read", &input, &mut platform)),
        "Missing"
    );
    platform.clock = os_boot::LAST_TICK - 10;
    let domains = platform.domains;
    assert_eq!(
        reason(controller.call(&role, "Read", &input, &mut platform)),
        "Invalid"
    );
    assert_eq!(platform.domains, domains);
}

#[test]
fn b03_initialize_establishes_policy_accounting_and_a_control_path_that_progresses_under_saturation()
 {
    let (mut controller, mut platform) = (controller(), Fake::default());
    assert!(controller.kernel.epoch().is_err());
    let epoch = controller
        .start(&empty(), &mut platform)
        .unwrap_or_default();
    let capacity = controller.profile.capacity.clone();
    let live = controller
        .kernel
        .epoch()
        .unwrap_or_else(|_| std::process::abort());
    assert_eq!(
        (live.policy.as_str(), live.capacity.threads),
        ("desktop", capacity.threads)
    );
    assert!(capacity.control_threads > 0);
    let staged = os_kernel::Staged {
        module: "m",
        profile: "browser-component",
        image: b"i",
        limits: capacity.limits,
        needs: &[],
    };
    let mut spawned = 0_u64;
    while live
        .spawn(&os_kernel::Caller::Loader, &staged, &mut platform)
        .is_ok()
    {
        spawned += 1;
    }
    assert_eq!(
        reason(live.spawn(&os_kernel::Caller::Loader, &staged, &mut platform)),
        "Exhausted"
    );
    assert_eq!(spawned, capacity.threads - capacity.control_threads);
    assert_eq!(controller.shutdown(&epoch, &mut platform), Ok(()));
    assert!(!controller.quarantined && controller.kernel.epoch().is_err());
}

#[test]
fn f05_v01_the_trusted_base_lists_each_privilege_owner_and_enforcement_and_every_owner_exists() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let text = std::fs::read_to_string(root.join("os/etc/trusted.toml")).unwrap_or_default();
    let declared: toml::Table = text.parse().unwrap_or_default();
    let entries = declared
        .get("trusted")
        .and_then(toml::Value::as_array)
        .cloned()
        .unwrap_or_default();
    assert!(entries.len() >= 5);
    for entry in &entries {
        let field = |key: &str| {
            entry
                .get(key)
                .and_then(toml::Value::as_str)
                .unwrap_or_default()
                .to_owned()
        };
        let owner = field("owner");
        assert!(root.join(&owner).exists(), "{owner}");
        assert!(
            !field("privilege").is_empty() && !field("enforcement").is_empty(),
            "{owner}"
        );
    }
    let owners: Vec<String> = entries
        .iter()
        .filter_map(|entry| {
            entry
                .get("owner")
                .and_then(toml::Value::as_str)
                .map(str::to_owned)
        })
        .collect();
    for privileged in [
        "modules/kernel",
        "modules/loader",
        "modules/boot",
        "modules/transpile",
        "os/boot/platform",
        "os/etc/policy.toml",
        "os/etc/profile.toml",
    ] {
        assert!(
            owners.iter().any(|owner| owner == privileged),
            "{privileged}"
        );
    }
    let profile: toml::Table = PROFILE.parse().unwrap_or_default();
    assert!(
        ["limits", "capacity", "clock", "security"]
            .iter()
            .all(|section| profile.contains_key(*section))
    );
}

#[test]
fn f01_every_built_service_crosses_components_only_through_catalog_contracts() {
    let modules = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    let controller = controller();
    let mut admitted = Vec::new();
    for folder in std::fs::read_dir(&modules)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
    {
        if !folder.join("manifest.toml").exists() {
            continue;
        }
        let bytes = std::fs::read(folder.join("build/artifact.wasm")).unwrap_or_default();
        let inspected = controller.loader.inspect(&bytes);
        assert!(inspected.is_ok(), "{}: {inspected:?}", folder.display());
        admitted.extend(inspected.map(|(_, manifest, _)| manifest.name));
    }
    admitted.sort();
    assert_eq!(
        admitted,
        [
            "authorization",
            "catalog",
            "display",
            "display-manager",
            "files",
            "install",
            "journal",
            "packages",
            "reset",
            "session",
            "supervisor"
        ]
    );
}

#[test]
fn f03_the_journal_built_by_cargo_and_by_componentize_js_is_admitted_alike() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let controller = controller();
    let admitted: Vec<_> = [
        "modules/journal/build/artifact.wasm",
        "docs/examples/journal/ts/build/artifact.wasm",
    ]
    .iter()
    .map(|path| {
        let bytes = std::fs::read(root.join(path)).unwrap_or_default();
        let inspected = controller.loader.inspect(&bytes);
        assert!(inspected.is_ok(), "{path}: {inspected:?}");
        inspected.map(|(_, manifest, _)| {
            let pin = manifest.image_pin.clone();
            (
                pin,
                Manifest {
                    image_pin: String::new(),
                    ..manifest
                },
            )
        })
    })
    .collect();
    let pins: Vec<_> = admitted.iter().flatten().map(|(pin, _)| pin).collect();
    let manifests: Vec<_> = admitted.iter().flatten().map(|(_, found)| found).collect();
    assert_eq!(manifests.len(), 2);
    assert_ne!(pins.first(), pins.last());
    assert_eq!(manifests.first(), manifests.last());
}
