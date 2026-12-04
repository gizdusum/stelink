#![no_std]
//! Stelink agreement registry.
//!
//! When both sides of a Stelink deal accept the same terms, Stelink records a
//! SHA-256 fingerprint of those terms here. Anyone can recompute the
//! fingerprint from the terms and check it against the ledger.
//!
//! * Records are namespaced by the account that writes them (`recorder`),
//!   which must authorise the call. Nobody can write into another account's
//!   namespace, so a reader always knows who vouched for a record.
//! * Records are write-once: an existing record is never overwritten.
//! * The contract holds no funds and has no admin.

use soroban_sdk::{contract, contracterror, contractevent, contractimpl, contracttype, Address, BytesN, Env};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Record {
    /// SHA-256 of the canonical agreement terms.
    pub terms_hash: BytesN<32>,
    /// Ledger close time when the record was written (Unix seconds).
    pub recorded_at: u64,
    /// Ledger sequence the record was written in.
    pub ledger: u32,
}

/// Emitted once per record, so indexers can follow new fingerprints.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Recorded {
    #[topic]
    pub recorder: Address,
    #[topic]
    pub agreement_id: BytesN<32>,
    pub terms_hash: BytesN<32>,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Record(Address, BytesN<32>),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// A record with this id already exists for this recorder.
    AlreadyRecorded = 1,
}

/// Records live for about a year before they need extending (5 s ledgers).
const TTL_THRESHOLD: u32 = 100_000;
const TTL_EXTEND_TO: u32 = 6_300_000;

#[contract]
pub struct AgreementRegistry;

#[contractimpl]
impl AgreementRegistry {
    /// Writes a fingerprint for `agreement_id` under `recorder`. Fails if one exists.
    pub fn record(env: Env, recorder: Address, agreement_id: BytesN<32>, terms_hash: BytesN<32>) -> Result<Record, Error> {
        recorder.require_auth();
        let key = Key::Record(recorder.clone(), agreement_id.clone());
        let store = env.storage().persistent();
        if store.has(&key) {
            return Err(Error::AlreadyRecorded);
        }
        let record = Record {
            terms_hash: terms_hash.clone(),
            recorded_at: env.ledger().timestamp(),
            ledger: env.ledger().sequence(),
        };
        store.set(&key, &record);
        store.extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        Recorded { recorder, agreement_id, terms_hash }.publish(&env);
        Ok(record)
    }

    /// Returns the record for `agreement_id` written by `recorder`, if any.
    pub fn get(env: Env, recorder: Address, agreement_id: BytesN<32>) -> Option<Record> {
        env.storage().persistent().get(&Key::Record(recorder, agreement_id))
    }

    /// True when `terms_hash` matches what `recorder` stored for `agreement_id`.
    pub fn verify(env: Env, recorder: Address, agreement_id: BytesN<32>, terms_hash: BytesN<32>) -> bool {
        match Self::get(env, recorder, agreement_id) {
            Some(record) => record.terms_hash == terms_hash,
            None => false,
        }
    }
}

#[cfg(test)]
mod test;
