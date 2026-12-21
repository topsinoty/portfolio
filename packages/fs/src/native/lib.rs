mod model;
mod tree;
mod volume;

use model::{Change, Copy, DirectoryEntry, Edit, FileInfo, IndexedFile};
use tree::{Node, Tree};
use tsify::{Ts, Tsify};
use volume::Volume;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct FileTree(Volume);

#[wasm_bindgen]
impl FileTree {
    #[wasm_bindgen(constructor)]
    pub fn new(
        index: Vec<Ts<IndexedFile>>,
        directories: Vec<String>,
        changes: Vec<Ts<Change>>,
        revision: u32,
        read_only: bool,
    ) -> Result<Self, JsError> {
        let entries = index
            .into_iter()
            .map(|f| f.to_rust())
            .collect::<Result<_, _>>()?;
        let changes = changes
            .into_iter()
            .map(|c| c.to_rust())
            .collect::<Result<_, _>>()?;
        let tree = Tree::new(entries, directories).map_err(JsError::new)?;
        Ok(Self(
            Volume::new(tree, changes, revision, read_only).map_err(JsError::new)?,
        ))
    }

    #[wasm_bindgen(getter)]
    pub fn revision(&self) -> u32 {
        self.0.revision
    }

    pub fn stat(&self, path: &str, revision: u32) -> Result<Option<Ts<FileInfo>>, JsError> {
        let tree = self.0.at(revision).map_err(JsError::new)?;
        Ok(tree
            .0
            .get(path)
            .map(|node| node.info().into_ts())
            .transpose()?)
    }

    pub fn read(&self, path: &str, revision: u32) -> Result<Option<Vec<u8>>, JsError> {
        let tree = self.0.at(revision).map_err(JsError::new)?;
        match tree.0.get(path) {
            Some(Node::Base { .. }) => Ok(None),
            Some(Node::File(bytes)) => Ok(Some(bytes.to_vec())),
            Some(Node::Directory) => Err(JsError::new("IS_DIRECTORY")),
            None => Err(JsError::new("NOT_FOUND")),
        }
    }

    pub fn list(&self, path: &str) -> Result<Vec<Ts<DirectoryEntry>>, JsError> {
        let entries = self.0.list(path).map_err(JsError::new)?;
        Ok(entries
            .into_iter()
            .map(|e| e.into_ts())
            .collect::<Result<_, _>>()?)
    }

    pub fn paths(&self, revision: u32) -> Result<Vec<String>, JsError> {
        let tree = self.0.at(revision).map_err(JsError::new)?;
        Ok(tree
            .0
            .iter()
            .filter(|(_, node)| **node != Node::Directory)
            .map(|(path, _)| path.clone())
            .collect())
    }

    pub fn stage(&mut self, expected: u32, edits: Vec<Ts<Edit>>) -> Result<Vec<Ts<Copy>>, JsError> {
        let edits = edits
            .into_iter()
            .map(|e| e.to_rust())
            .collect::<Result<_, _>>()?;
        let files = self.0.stage(expected, edits).map_err(JsError::new)?;
        Ok(files
            .into_iter()
            .map(|f| f.into_ts())
            .collect::<Result<_, _>>()?)
    }

    pub fn fill(&mut self, path: &str, bytes: Vec<u8>) -> Result<(), JsError> {
        self.0.fill(path, bytes).map_err(JsError::new)
    }

    pub fn changes(&self, staged: bool) -> Result<Vec<Ts<Change>>, JsError> {
        let changes = self.0.changes(staged).map_err(JsError::new)?;
        Ok(changes
            .into_iter()
            .map(|c| c.into_ts())
            .collect::<Result<_, _>>()?)
    }

    pub fn finish(&mut self, saved: bool) -> Result<u32, JsError> {
        self.0.finish(saved).map_err(JsError::new)
    }
}

#[cfg(test)]
mod tests;
