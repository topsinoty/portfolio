use crate::files::store::Files;
use crate::files::tree::{Result, normalize};
use crate::files::{Edit, FilesEffect, FilesMessage};
use serde_bytes::ByteBuf;
use std::collections::BTreeMap;

pub(super) struct Transaction {
    revision: u32,
    files: BTreeMap<String, Vec<u8>>,
    edits: Vec<Edit>,
}

impl Files {
    pub(super) fn transaction(&mut self, message: FilesMessage) -> Result<Vec<FilesEffect>> {
        match message {
            FilesMessage::BeginTransaction {
                id,
                revision,
                entries,
            } => {
                if self.transactions.contains_key(&id) {
                    return Err("TRANSACTION_EXISTS");
                }
                let files = entries
                    .into_iter()
                    .map(|(path, bytes)| Ok((normalize(&path)?, bytes.into_vec())))
                    .collect::<Result<BTreeMap<_, _>>>()?;
                self.transactions.insert(
                    id,
                    Transaction {
                        revision,
                        files,
                        edits: vec![],
                    },
                );
                Ok(vec![FilesEffect::TransactionBegun { id }])
            }
            FilesMessage::ReadTransaction { id, path } => {
                let path = normalize(&path)?;
                let value = self
                    .transactions
                    .get(&id)
                    .ok_or("NO_TRANSACTION")?
                    .files
                    .get(&path)
                    .map(|value| ByteBuf::from(value.clone()));
                Ok(vec![FilesEffect::TransactionValue { id, value }])
            }
            FilesMessage::WriteTransaction { id, path, value } => {
                let path = normalize(&path)?;
                let value = value.into_vec();
                let transaction = self.transactions.get_mut(&id).ok_or("NO_TRANSACTION")?;
                transaction.files.insert(path.clone(), value.clone());
                transaction
                    .edits
                    .push(Edit::Modify(crate::files::Change::Write { path, value }));
                Ok(vec![FilesEffect::TransactionChanged { id }])
            }
            FilesMessage::RemoveTransaction { id, path } => {
                let path = normalize(&path)?;
                let transaction = self.transactions.get_mut(&id).ok_or("NO_TRANSACTION")?;
                transaction.files.remove(&path);
                transaction
                    .edits
                    .push(Edit::Modify(crate::files::Change::Remove { path }));
                Ok(vec![FilesEffect::TransactionChanged { id }])
            }
            FilesMessage::TakeTransaction { id } => {
                let transaction = self.transactions.get(&id).ok_or("NO_TRANSACTION")?;
                Ok(vec![FilesEffect::TransactionEdits {
                    id,
                    revision: transaction.revision,
                    edits: transaction.edits.clone(),
                }])
            }
            FilesMessage::DropTransaction { id } => {
                self.transactions.remove(&id);
                Ok(vec![FilesEffect::TransactionDropped { id }])
            }
            _ => Err("NOT_A_TRANSACTION"),
        }
    }
}
