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
