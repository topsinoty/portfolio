pub mod store;
pub mod tree;

use std::cell::RefCell;
use std::collections::BTreeMap;

use os_contracts::os::types::types::{Entries, Error, Id, Reason};
use os_contracts::rejected;

use store::{decode, encode, retained, revision};
use tree::{Tree, resolve};

wit_bindgen::generate!({
    inline: "package os:files-service; world service { import os:process/process@0.4.1; import os:storage/storage@0.4.1; export os:files/files@0.4.0; }",
    path: "../../os/share/contracts/wit",
    world: "os:files-service/service",
    with: { "os:types/types@0.4.0": os_contracts::os::types::types },
    generate_all,
});

use os::process::process::origin;
use os::storage::storage;

const CURRENT: &str = "files/tree";

#[derive(Default)]
struct State {
    tree: Option<Tree>,
    cwd: BTreeMap<Id, String>,
}

thread_local! {
    static STATE: RefCell<State> = RefCell::new(State::default());
}

/// The live tree, read from storage on first use.
fn tree() -> Result<Tree, Error> {
    if let Some(tree) = STATE.with_borrow(|state| state.tree.clone()) {
        return Ok(tree);
    }
    let tree = match storage::get(CURRENT)? {
        Some(bytes) => decode(&bytes)?,
        None => Tree::default(),
    };
    STATE.with_borrow_mut(|state| state.tree = Some(tree.clone()));
    Ok(tree)
}

/// Store first, then expose: a failed write leaves both copies at the previous tree.
fn commit(tree: Tree) -> Result<(), Error> {
    storage::put(&encode(&tree), CURRENT)?;
    STATE.with_borrow_mut(|state| state.tree = Some(tree));
    Ok(())
}

/// A path resolved against the caller's own working directory.
fn path(relative: &str) -> Result<(Id, String), Error> {
    let caller = origin()?.process;
    let base = STATE
        .with_borrow(|state| state.cwd.get(&caller).cloned())
        .unwrap_or_else(|| "/".to_owned());
    Ok((caller.clone(), resolve(&base, relative)?))
}

struct Files;

impl exports::os::files::files::Guest for Files {
    fn read(relative: Id) -> Result<Vec<u8>, Error> {
        tree()?.read(&path(&relative)?.1)
    }
    fn write(data: Vec<u8>, relative: Id) -> Result<(), Error> {
        let mut next = tree()?;
        next.write(&path(&relative)?.1, data)?;
        commit(next)
    }
    fn stat(relative: Id) -> Result<exports::os::files::files::StatOutput, Error> {
        let (directory, size) = tree()?.stat(&path(&relative)?.1)?;
        Ok(exports::os::files::files::StatOutput { directory, size })
    }
    fn list(relative: Id) -> Result<Entries, Error> {
        tree()?.list(&path(&relative)?.1)
    }
    fn chdir(relative: Id) -> Result<Id, Error> {
        let (caller, target) = path(&relative)?;
        tree()?.directory(&target)?;
        STATE.with_borrow_mut(|state| state.cwd.insert(caller, target.clone()));
        Ok(target)
    }
    fn checkpoint() -> Result<Id, Error> {
        let bytes = encode(&tree()?);
        let id = revision(&bytes);
        storage::put(&bytes, &format!("files/revisions/{id}"))?;
        Ok(id)
    }
    fn restore(id: Id) -> Result<(), Error> {
        let Some(bytes) = storage::get(&format!("files/revisions/{id}"))? else {
            return Err(rejected(Reason::Missing));
        };
        commit(retained(&bytes, &id)?)
    }
}

export!(Files);
