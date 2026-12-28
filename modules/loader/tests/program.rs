mod support;

use os_kernel::{Caller, Turn};
use support::{Fake, Spec, artifact, contract, epoch, interface, live, loader};

#[test]
fn s05_each_program_invocation_runs_in_a_process_of_its_own_that_ends_with_its_call() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    let program = Spec {
        name: "program",
        imports: &[],
        exports: &["Program"],
        needs: &[],
        threads: 2,
    };
    let shell = Spec {
        name: "shell",
        imports: &[("p", "Program", false)],
        exports: &["B"],
        needs: &[(os_loader::PROGRAM, "Run")],
        threads: 4,
    };
    loader
        .approved
        .insert(("demo#B".into(), os_loader::PROGRAM.into(), "Run".into()));
    loader.load(&artifact(&program)).unwrap_or_default();
    loader.load(&artifact(&shell)).unwrap_or_default();
    let instance = loader
        .require(&contract("B"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    let consumer = loader.locate(&instance).unwrap_or_default();
    let template = live(&mut kernel)
        .links
        .values()
        .map(|link| link.provider.clone())
        .next()
        .unwrap_or_default();
    let alias = interface("Program");
    let callers: Vec<String> = ["first", "second"]
        .iter()
        .map(|_| {
            live(&mut kernel)
                .fork_thread(
                    &Caller::Loader,
                    &consumer,
                    "shell#main",
                    b"{}",
                    &mut platform,
                )
                .unwrap_or_default()
        })
        .collect();
    for caller in &callers {
        let payload = br#"{"arguments":["", "x", ""]}"#.to_vec();
        assert_eq!(
            live(&mut kernel).route(&consumer, caller, &alias, "Run", payload, &mut platform),
            Ok(None)
        );
    }
    assert_eq!(live(&mut kernel).unbound().len(), 2);
    assert_eq!(
        loader.invoke(live(&mut kernel), &mut platform),
        Ok(Vec::new())
    );
    let providers: Vec<String> = live(&mut kernel)
        .calls
        .values()
        .map(|call| call.provider.clone())
        .collect();
    assert_eq!(providers.len(), 2);
    assert_ne!(providers.first(), providers.last());
    assert!(providers.iter().all(|provider| *provider != template));
    let epoch = live(&mut kernel);
    let domains: Vec<String> = providers
        .iter()
        .filter_map(|provider| epoch.processes.get(provider))
        .map(|process| process.domain.clone())
        .collect();
    assert_ne!(domains.first(), domains.last());
    assert!(
        loader
            .instances
            .values()
            .all(|found| !providers.contains(&found.process))
    );
    while live(&mut kernel)
        .turn(&mut platform)
        .is_ok_and(|turn| turn != Turn::Idle)
    {}
    assert!(live(&mut kernel).calls.is_empty());
    let module = loader
        .staged
        .iter()
        .find(|(_, stage)| stage.manifest.name == "program")
        .map(|(id, _)| id.clone())
        .unwrap_or_default();
    assert_eq!(
        loader.invoke(live(&mut kernel), &mut platform),
        Ok(vec![module.clone(), module]),
        "the fake answers no output, so each invocation faults (Q05) and is reported once"
    );
    assert_eq!(
        loader.invoke(live(&mut kernel), &mut platform),
        Ok(Vec::new())
    );
    assert!(loader.invocations.is_empty());
    for provider in &providers {
        assert!(
            live(&mut kernel)
                .processes
                .get(provider)
                .is_some_and(|process| process.end.is_some())
        );
    }
    assert!(
        live(&mut kernel)
            .processes
            .get(&template)
            .is_some_and(|process| process.end.is_none())
    );
}

#[test]
fn s05_only_program_calls_leave_the_template_and_other_exports_keep_their_process() {
    let (mut loader, mut kernel, mut platform) = (loader(), epoch(), Fake::default());
    let both = Spec {
        name: "both",
        imports: &[],
        exports: &["Program", "B"],
        needs: &[],
        threads: 2,
    };
    let consumer = Spec {
        name: "consumer",
        imports: &[("b", "B", false)],
        exports: &["C"],
        needs: &[("demo#B", "Call")],
        threads: 4,
    };
    loader.load(&artifact(&both)).unwrap_or_default();
    loader.load(&artifact(&consumer)).unwrap_or_default();
    let instance = loader
        .require(&contract("C"), live(&mut kernel), &mut platform)
        .unwrap_or_default();
    let caller = loader.locate(&instance).unwrap_or_default();
    let template = live(&mut kernel)
        .links
        .values()
        .map(|link| link.provider.clone())
        .next()
        .unwrap_or_default();
    let thread = live(&mut kernel)
        .fork_thread(
            &Caller::Loader,
            &caller,
            "consumer#main",
            b"{}",
            &mut platform,
        )
        .unwrap_or_default();
    assert_eq!(
        live(&mut kernel).route(
            &caller,
            &thread,
            &interface("B"),
            "Call",
            b"{}".to_vec(),
            &mut platform
        ),
        Ok(None)
    );
    assert!(live(&mut kernel).unbound().is_empty());
    assert!(
        live(&mut kernel)
            .calls
            .values()
            .all(|call| call.provider == template && call.handler.is_some())
    );
}
