#![cfg(test)]
use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::{BytesN, Env};

fn setup() -> (Env, AgreementRegistryClient<'static>) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.timestamp = 1_800_000_000;
        l.sequence_number = 42;
    });
    let id = env.register(AgreementRegistry, ());
    let client = AgreementRegistryClient::new(&env, &id);
    (env, client)
}

#[test]
fn records_once_and_verifies() {
    let (env, client) = setup();
    let recorder = Address::generate(&env);
    let agreement = BytesN::from_array(&env, &[1; 32]);
    let terms = BytesN::from_array(&env, &[7; 32]);

    let record = client.record(&recorder, &agreement, &terms);
    assert_eq!(record.terms_hash, terms);
    assert_eq!(record.recorded_at, 1_800_000_000);
    assert_eq!(record.ledger, 42);
    assert_eq!(client.get(&recorder, &agreement), Some(record));
    assert!(client.verify(&recorder, &agreement, &terms));
    assert!(!client.verify(&recorder, &agreement, &BytesN::from_array(&env, &[8; 32])));
}

#[test]
fn never_overwrites() {
    let (env, client) = setup();
    let recorder = Address::generate(&env);
    let agreement = BytesN::from_array(&env, &[1; 32]);
    client.record(&recorder, &agreement, &BytesN::from_array(&env, &[7; 32]));
    let again = client.try_record(&recorder, &agreement, &BytesN::from_array(&env, &[9; 32]));
    assert_eq!(again, Err(Ok(Error::AlreadyRecorded)));
    assert!(client.verify(&recorder, &agreement, &BytesN::from_array(&env, &[7; 32])));
}

#[test]
fn records_are_namespaced_by_recorder() {
    let (env, client) = setup();
    let stelink = Address::generate(&env);
    let someone_else = Address::generate(&env);
    let agreement = BytesN::from_array(&env, &[1; 32]);
    client.record(&someone_else, &agreement, &BytesN::from_array(&env, &[9; 32]));
    assert_eq!(client.get(&stelink, &agreement), None);
    client.record(&stelink, &agreement, &BytesN::from_array(&env, &[7; 32]));
    assert!(client.verify(&stelink, &agreement, &BytesN::from_array(&env, &[7; 32])));
}

#[test]
fn requires_the_recorders_signature() {
    let env = Env::default();
    let id = env.register(AgreementRegistry, ());
    let client = AgreementRegistryClient::new(&env, &id);
    let recorder = Address::generate(&env);
    let result = client.try_record(&recorder, &BytesN::from_array(&env, &[1; 32]), &BytesN::from_array(&env, &[7; 32]));
    assert!(result.is_err());
}

#[test]
fn unknown_records_do_not_verify() {
    let (env, client) = setup();
    let recorder = Address::generate(&env);
    assert!(!client.verify(&recorder, &BytesN::from_array(&env, &[3; 32]), &BytesN::from_array(&env, &[7; 32])));
}
