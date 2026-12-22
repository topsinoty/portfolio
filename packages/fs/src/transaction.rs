use crate::files::Files;
use crate::tree::{Result, normalize};
use crate::{Edit, Effect, Message};
use serde_bytes::ByteBuf;
use std::collections::BTreeMap;

pub(super) struct Transaction {
    revision: u32,
    files: BTreeMap<String, Vec<u8>>,
    edits: Vec<Edit>,
}

impl Files {
    pub(super) fn transaction(&mut self, message: Message) -> Result<Vec<Effect>> {
        match message {
            Message::BeginTransaction {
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
                Ok(vec![Effect::TransactionBegun { id }])
            }
            Message::ReadTransaction { id, path } => {
                let path = normalize(&path)?;
                let value = self
                    .transactions
                    .get(&id)
                    .ok_or("NO_TRANSACTION")?
                    .files
                    .get(&path)
                    .map(|value| ByteBuf::from(value.clone()));
                Ok(vec![Effect::TransactionValue { id, value }])
            }
            Message::WriteTransaction { id, path, value } => {
                let path = normalize(&path)?;
                let value = value.into_vec();
                let transaction = self.transactions.get_mut(&id).ok_or("NO_TRANSACTION")?;
                transaction.files.insert(path.clone(), value.clone());
                transaction
                    .edits
                    .push(Edit::Modify(crate::Change::Write { path, value }));
                Ok(vec![Effect::TransactionChanged { id }])
            }
            Message::RemoveTransaction { id, path } => {
                let path = normalize(&path)?;
                let transaction = self.transactions.get_mut(&id).ok_or("NO_TRANSACTION")?;
                transaction.files.remove(&path);
                transaction
                    .edits
                    .push(Edit::Modify(crate::Change::Remove { path }));
                Ok(vec![Effect::TransactionChanged { id }])
            }
            Message::TakeTransaction { id } => {
                let transaction = self.transactions.get(&id).ok_or("NO_TRANSACTION")?;
                Ok(vec![Effect::TransactionEdits {
                    id,
                    revision: transaction.revision,
                    edits: transaction.edits.clone(),
                }])
            }
            Message::DropTransaction { id } => {
                self.transactions.remove(&id);
                Ok(vec![Effect::TransactionDropped { id }])
            }
            _ => Err("NOT_A_TRANSACTION"),
        }
    }
}
