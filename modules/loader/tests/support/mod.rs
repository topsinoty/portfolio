use std::collections::{BTreeMap, BTreeSet};

use os_kernel::{Caller, Capacity, Cause, Contract, Epoch, Id, Kernel, Limits, Outcome, Platform};
use os_loader::{Loader, Release, pack, pin};

#[path = "image.rs"]
mod component;
pub use component::image;

#[derive(Default)]
pub struct Fake {
    pub domains: u64,
    /// Prepare refuses once this many domains exist, to fail an activation part way.
    pub refuse_after: Option<u64>,
    pub accessed: Vec<(Id, Id, Vec<u8>)>,
}

impl Platform for Fake {
    fn probe(&mut self) -> Outcome<(Vec<Id>, Vec<Id>, os_kernel::Bounds)> {
        let limits = os_kernel::Limits {
            memory_bytes: 1000,
            threads: 4,
            outstanding_calls: 4,
        };
        Ok((
            vec!["browser-component".into()],
            vec![],
            os_kernel::Bounds {
                ticks_per_second: 1000,
                interrupt_ticks: 50,
                transition_ticks: 5000,
                max_payload_bytes: 64,
                limits,
            },
        ))
    }
    fn prepare(&mut self, _: &str, _: &[u8]) -> Outcome<Id> {
        if self.refuse_after.is_some_and(|limit| self.domains >= limit) {
            return os_kernel::reject(os_kernel::Reason::Exhausted);
        }
        self.domains += 1;
        Ok(format!("domain-{}", self.domains))
    }
    fn dispatch(&mut self, _: &str, _: &str, _: u64) -> Outcome<(Cause, Option<i32>)> {
        Ok((Cause::Exit, Some(0)))
    }
    fn receive(&mut self, _: &str, _: &str) -> Outcome<(Option<Id>, Option<Id>, Vec<u8>)> {
        Ok((None, None, Vec::new()))
    }
    fn transfer(&mut self, _: &str, _: &str, _: Option<&str>, _: &[u8]) -> Outcome<()> {
        Ok(())
    }
    fn interrupt(&mut self, _: &str) -> Outcome<()> {
        Ok(())
    }
    fn discard(&mut self, _: &str) -> Outcome<()> {
        Ok(())
    }
    fn now(&mut self) -> Outcome<u64> {
        Ok(0)
    }
    fn access(&mut self, facility: &str, operation: &str, payload: &[u8]) -> Outcome<Vec<u8>> {
        self.accessed
            .push((facility.to_owned(), operation.to_owned(), payload.to_vec()));
        Ok(b"{\"ok\":{}}".to_vec())
    }
}

pub fn bundle(service: &str) -> Vec<u8> {
    format!("bundle {service}").into_bytes()
}

pub fn contract(service: &str) -> Contract {
    Contract {
        service: if service == "Program" {
            os_loader::PROGRAM.to_owned()
        } else {
            format!("demo#{service}")
        },
        version: "1".into(),
        pin: pin(&bundle(service)),
    }
}

pub fn interface(service: &str) -> String {
    format!("demo:{0}/{0}@1", service.to_lowercase())
}

pub fn loader() -> Loader {
    let catalog = ["A", "B", "C", "D", "F", "Program"]
        .iter()
        .map(|service| Release {
            contract: contract(service),
            interface: interface(service),
        })
        .collect();
    let approved = ["A", "B", "C", "D", "F"]
        .iter()
        .flat_map(|role| {
            ["demo#A", "demo#B", "demo#C"]
                .map(|target| (format!("demo#{role}"), target.to_owned(), "Call".to_owned()))
        })
        .collect::<BTreeSet<_>>();
    Loader {
        profile: "browser-component".into(),
        catalog,
        approved,
        facilities: BTreeSet::new(),
        choices: BTreeMap::new(),
        max_artifact: 1 << 20,
        staged: BTreeMap::new(),
        instances: BTreeMap::new(),
        replacing: Vec::new(),
        retired: BTreeSet::new(),
        invocations: BTreeMap::new(),
        next: 0,
    }
}

pub fn epoch() -> Kernel {
    let limits = Limits {
        memory_bytes: 1000,
        threads: 4,
        outstanding_calls: 4,
    };
    let capacity = Capacity {
        limits,
        memory_bytes: 4000,
        threads: 64,
        outstanding_calls: 64,
        leases: 64,
        control_threads: 1,
        queue: 4,
        max_payload_bytes: 64,
        budget: 50,
    };
    let mut kernel = Kernel::default();
    assert_eq!(
        kernel.initialize(&Caller::Controller, "e1", "policy", capacity),
        Ok(())
    );
    kernel
}

pub fn live(kernel: &mut Kernel) -> &mut Epoch {
    kernel.epoch().unwrap_or_else(|_| std::process::abort())
}

pub struct Spec<'a> {
    pub name: &'a str,
    pub imports: &'a [(&'a str, &'a str, bool)],
    pub exports: &'a [&'a str],
    pub needs: &'a [(&'a str, &'a str)],
    pub threads: i64,
}

pub fn manifest(spec: &Spec, image: &[u8]) -> String {
    let triple = |service: &str| {
        let found = contract(service);
        format!(
            "{{ service = '{}', version = '{}', pin = '{}' }}",
            found.service, found.version, found.pin
        )
    };
    let imports: Vec<String> = spec
        .imports
        .iter()
        .map(|(_, service, optional)| {
            format!(
                "{{ alias = '{}', optional = {optional}, contract = {} }}",
                interface(service),
                triple(service)
            )
        })
        .collect();
    let exports: Vec<String> = spec.exports.iter().map(|service| triple(service)).collect();
    let needs: Vec<String> = spec
        .needs
        .iter()
        .map(|(target, action)| format!("{{ target = '{target}', action = '{action}' }}"))
        .collect();
    format!(
        "name = '{}'\nversion = '1.0.0'\nprofile = 'browser-component'\nimage-pin = '{}'\nimports = [{}]\nexports = [{}]\nneeds = [{}]\n\n[limits]\nmemory-bytes = 100\nthreads = {}\noutstanding-calls = 2\n",
        spec.name,
        pin(image),
        imports.join(", "),
        exports.join(", "),
        needs.join(", "),
        spec.threads
    )
}

pub fn artifact(spec: &Spec) -> Vec<u8> {
    let image = image(
        &spec
            .imports
            .iter()
            .map(|(_, service, _)| interface(service))
            .collect::<Vec<_>>(),
        &spec
            .exports
            .iter()
            .map(|service| interface(service))
            .collect::<Vec<_>>(),
        0,
    );
    seal(
        &image,
        manifest(spec, &image).as_bytes(),
        spec.imports
            .iter()
            .map(|(_, service, _)| *service)
            .chain(spec.exports.iter().copied())
            .map(bundle)
            .collect(),
    )
}

pub fn seal(image: &[u8], manifest: &[u8], bundles: Vec<Vec<u8>>) -> Vec<u8> {
    pack(image, manifest, &bundles)
}
