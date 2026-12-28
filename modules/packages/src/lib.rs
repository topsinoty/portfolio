pub mod records;

use os_contracts::os::types::types::{Error, Id, Ids, Manifest};

wit_bindgen::generate!({
    inline: "package os:packages-service; world service { import os:loader/loader@0.4.0; import os:storage/storage@0.4.1; export os:packages/packages@0.4.0; }",
    path: "../../os/share/contracts/wit",
    world: "os:packages-service/service",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use os::loader::loader;
use os::storage::storage;

/// The loader's own contract and the storage facility, through the module's imports.
struct Imports;

impl records::Host for Imports {
    fn inspect(&mut self, artifact: &[u8]) -> Result<(Id, Manifest), Error> {
        loader::inspect(artifact).map(|found| (found.module, found.manifest))
    }
    fn load(&mut self, artifact: &[u8]) -> Result<Id, Error> {
        loader::load(artifact)
    }
    fn activate(&mut self, module: &str) -> Result<Id, Error> {
        loader::activate(module)
    }
    fn unload(&mut self, module: &str) -> Result<(), Error> {
        loader::unload(module)
    }
    fn get(&mut self, key: &str) -> Result<Option<Vec<u8>>, Error> {
        storage::get(key)
    }
    fn put(&mut self, data: &[u8], key: &str) -> Result<(), Error> {
        storage::put(data, key)
    }
}

struct Packages;

impl exports::os::packages::packages::Guest for Packages {
    fn install(artifact: Vec<u8>) -> Result<Id, Error> {
        records::install(&mut Imports, &artifact)
    }
    fn list_installed() -> Result<Ids, Error> {
        records::list(&mut Imports)
    }
    fn describe(module: Id) -> Result<Manifest, Error> {
        records::describe(&mut Imports, &module)
    }
    fn start(module: Id) -> Result<Id, Error> {
        records::start(&mut Imports, &module)
    }
    fn remove(module: Id) -> Result<(), Error> {
        records::remove(&mut Imports, &module)
    }
}

export!(Packages);
