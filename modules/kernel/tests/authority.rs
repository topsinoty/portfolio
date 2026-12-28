mod support;

use os_contracts::os::types::types::Right;
use os_kernel::{Caller, Kernel};
use support::{Fake, booted, linked, reason, spawn};

fn epoch(kernel: &mut Kernel) -> &mut os_kernel::Epoch {
    kernel.epoch().unwrap_or_else(|_| std::process::abort())
}

#[test]
fn f07_an_unauthorized_caller_learns_nothing_about_whether_a_target_exists() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let outsider = Caller::Process(spawn(&mut kernel, &mut platform));
    let (target, _, grant) = linked(&mut kernel, &mut platform);
    for name in [target.as_str(), "e1:process:absent"] {
        let live = epoch(&mut kernel);
        assert_eq!(
            reason(live.kill(&outsider, name, &mut platform)),
            "Denied",
            "kill {name}"
        );
        assert_eq!(
            reason(live.suspend(&outsider, name)),
            "Denied",
            "suspend {name}"
        );
        assert_eq!(
            reason(live.resume(&outsider, name)),
            "Denied",
            "resume {name}"
        );
        assert_eq!(reason(live.wait(&outsider, name)), "Denied", "wait {name}");
    }
    for name in [grant.as_str(), "e1:grant:absent"] {
        assert_eq!(
            reason(epoch(&mut kernel).revoke(&outsider, name, &mut platform)),
            "Denied",
            "revoke {name}"
        );
    }
    let absent = Right {
        subject: "e1:process:absent".into(),
        target: "demo#Echo".into(),
        action: "Say".into(),
    };
    assert_eq!(
        reason(epoch(&mut kernel).grant(&outsider, absent)),
        "Denied"
    );
}

#[test]
fn i07_a_restarted_module_inherits_no_authority_from_its_old_identity() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let old = spawn(&mut kernel, &mut platform);
    let right = |subject: &str| Right {
        subject: subject.into(),
        target: "demo#Echo".into(),
        action: "Say".into(),
    };
    assert!(
        epoch(&mut kernel)
            .grant(&Caller::Loader, right(&old))
            .is_ok()
    );
    assert_eq!(
        epoch(&mut kernel).kill(&Caller::Loader, &old, &mut platform),
        Ok(())
    );
    let fresh = spawn(&mut kernel, &mut platform);
    assert_ne!(fresh, old);
    assert!(!epoch(&mut kernel).holds(&fresh, "demo#Echo", "Say"));
    assert!(!epoch(&mut kernel).holds(&old, "demo#Echo", "Say"));
    assert_eq!(
        reason(epoch(&mut kernel).grant(&Caller::Loader, right(&old))),
        "Missing"
    );
}

#[test]
fn f05_an_ordinary_module_is_denied_every_privileged_entry_to_spawning_linking_grants_dispatch_and_the_epoch()
 {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let ordinary = Caller::Process(spawn(&mut kernel, &mut platform));
    let (target, provider, grant) = linked(&mut kernel, &mut platform);
    let lease = epoch(&mut kernel)
        .reserve(&Caller::Loader, &target, "memory", 10)
        .unwrap_or_default();
    let staged = os_kernel::Staged {
        module: "m",
        profile: "browser-component",
        image: b"i",
        limits: support::limits(),
        needs: &[],
    };
    let right = Right {
        subject: target.clone(),
        target: "os.process#Process".into(),
        action: "Kill".into(),
    };
    let request = os_kernel::Request {
        service: "demo#Echo",
        operation: "Say",
        payload: b"{}",
    };
    let contract = support::contract();
    let live = epoch(&mut kernel);
    let attempts = [
        (
            "spawn",
            reason(live.spawn(&ordinary, &staged, &mut platform)),
        ),
        (
            "link",
            reason(live.link(&ordinary, &target, &provider, "other", contract)),
        ),
        (
            "unlink",
            reason(live.unlink(&ordinary, &target, "demo:echo/echo@1", &mut platform)),
        ),
        (
            "retarget",
            reason(live.retarget(&ordinary, &provider, &target)),
        ),
        ("grant", reason(live.grant(&ordinary, right))),
        (
            "revoke",
            reason(live.revoke(&ordinary, &grant, &mut platform)),
        ),
        (
            "invoke",
            reason(live.invoke(&ordinary, &provider, &request, &mut platform)),
        ),
        (
            "fork",
            reason(live.fork_thread(&ordinary, &target, "demo#Say", b"{}", &mut platform)),
        ),
        ("suspend", reason(live.suspend(&ordinary, &target))),
        ("resume", reason(live.resume(&ordinary, &target))),
        ("kill", reason(live.kill(&ordinary, &target, &mut platform))),
        ("wait", reason(live.wait(&ordinary, &target))),
        (
            "reserve",
            reason(live.reserve(&ordinary, &target, "memory", 1)),
        ),
        ("release", reason(live.release_lease(&ordinary, &lease))),
    ];
    for (entry, refused) in attempts {
        assert_eq!(refused, "Denied", "{entry}");
    }
    let epoch_id = live.id.clone();
    let capacity = live.capacity.clone();
    assert_eq!(
        reason(kernel.halt(&ordinary, &epoch_id, &mut platform)),
        "Denied"
    );
    assert_eq!(
        reason(kernel.initialize(&ordinary, "e2", "policy", capacity)),
        "Denied"
    );
    assert!(
        epoch(&mut kernel)
            .processes
            .get(&target)
            .is_some_and(|found| found.end.is_none())
    );
}
