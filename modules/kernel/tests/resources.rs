mod support;

use os_kernel::{Caller, End, Kernel};
use support::{Fake, booted, linked, reason, spawn};

fn epoch(kernel: &mut Kernel) -> &mut os_kernel::Epoch {
    kernel.epoch().unwrap_or_else(|_| std::process::abort())
}

#[test]
fn r03_each_lease_lives_until_its_holder_ends_and_the_last_end_reclaims_everything() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let (first, second, _) = linked(&mut kernel, &mut platform);
    for holder in [&first, &second] {
        assert!(
            epoch(&mut kernel)
                .reserve(&Caller::Loader, holder, "memory", 500)
                .is_ok()
        );
    }
    assert_eq!(
        epoch(&mut kernel).kill(&Caller::Loader, &first, &mut platform),
        Ok(())
    );
    assert_eq!(epoch(&mut kernel).reserved("memory"), 500);
    assert!(
        epoch(&mut kernel)
            .leases
            .values()
            .all(|lease| lease.process == second)
    );
    assert_eq!(
        epoch(&mut kernel).kill(&Caller::Loader, &second, &mut platform),
        Ok(())
    );
    assert_eq!(epoch(&mut kernel).reserved("memory"), 0);
    assert!(epoch(&mut kernel).links.is_empty() && epoch(&mut kernel).grants.is_empty());
}

#[test]
fn r04_kill_completes_with_every_ordinary_quota_exhausted() {
    let (mut kernel, mut platform) = (booted(), Fake::default());
    let mut processes = Vec::new();
    while let Ok(process) = epoch(&mut kernel).spawn(
        &Caller::Loader,
        &os_kernel::Staged {
            module: "m",
            profile: "browser-component",
            image: b"i",
            limits: support::limits(),
            needs: &[],
        },
        &mut platform,
    ) {
        processes.push(process);
    }
    let first = processes.first().cloned().unwrap_or_default();
    while epoch(&mut kernel)
        .reserve(&Caller::Loader, &first, "memory", 100)
        .is_ok()
    {}
    let caller = Caller::Process(first.clone());
    while epoch(&mut kernel)
        .fork_thread(&Caller::Loader, &first, "work", b"{}", &mut platform)
        .is_ok()
    {}
    assert_eq!(
        reason(epoch(&mut kernel).reserve(&caller, &first, "memory", 100)),
        "Exhausted"
    );
    assert!(processes.len() > 1);
    for process in &processes {
        assert_eq!(
            epoch(&mut kernel).kill(&Caller::Loader, process, &mut platform),
            Ok(())
        );
        assert_eq!(
            epoch(&mut kernel).wait(&Caller::Loader, process),
            Ok(Some((End::Killed, None)))
        );
    }
    assert_eq!(
        (
            epoch(&mut kernel).reserved("memory"),
            epoch(&mut kernel).live_threads()
        ),
        (0, 0)
    );
    assert!(spawn(&mut kernel, &mut platform).starts_with("e1:"));
}
