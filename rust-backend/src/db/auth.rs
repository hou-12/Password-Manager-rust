// db/auth.rs

// use argon2::Params;
use secrecy::{SecretString, SecretVec};
use crate::db::crypto::{Argon2SaltParams, derive_master_key, CryptoError};
use std::path::Path;

/// A struct representing the master key derived from the user's password.
pub struct MasterKey {
    pub key: SecretVec<u8>, // The 32-byte (or configured) key used for encryption/decryption.
}

#[allow(dead_code)]
impl MasterKey {

    /// Derives a master key from the provided `password` **and** the
    /// Argon2SaltParams (which includes both the salt and Argon2 settings).
    pub fn from_password_and_params(
        password: String,
        params: &Argon2SaltParams,
        app_data_dir: &str,
    ) -> Result<Self, CryptoError> {
        let secret_password = SecretString::new(password);
       
        let derived_key = derive_master_key(&secret_password, params, Path::new(app_data_dir))?;
        Ok(MasterKey {
            key: derived_key,
        })
    }

    /// (Optional) Generates a new Argon2SaltParams + derived key.
    /// This might be used if you want a single call that:
    ///   1) creates a new random salt,
    ///   2) sets default Argon2 parameters,
    ///   3) derives the key.
    /// Then you can store the Argon2SaltParams somewhere (JSON file).
    pub fn generate_new_key(
        password: String,
        memory_kib: u32,
        iterations: u32,
        parallelism: u32,
        output_len: u32,
        app_data_dir: &str,
    ) -> Result<(Argon2SaltParams, Self), CryptoError> {
        // Generate new salt
        let mut salt = [0u8; 16];
        use rand::rngs::OsRng;
        use rand::RngCore;
        OsRng.fill_bytes(&mut salt);

        // Build a struct with the chosen Argon2 settings
        let argon_params = Argon2SaltParams {
            salt,
            memory_kib,
            iterations,
            parallelism,
            output_len,
        };

        // Derive the key
        let secret_password = SecretString::new(password);
        let derived_key = derive_master_key(&secret_password, &argon_params, Path::new(app_data_dir))?;

        Ok((
            argon_params,
            MasterKey {
                key: derived_key,
            },
        ))
    }
}
