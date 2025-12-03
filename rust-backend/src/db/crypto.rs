use secrecy::{SecretString, SecretVec, ExposeSecret};
use zeroize::Zeroize;
use argon2::{Argon2, Params, Algorithm, Version};
use serde::{Deserialize, Serialize};
use rand::rngs::OsRng;
use rand::RngCore;
use hmac::{Hmac, Mac};
use sha2::Sha256;
type HmacSha256 = Hmac<Sha256>;


#[cfg(unix)]
use std::fs::set_permissions;
use std::fs::OpenOptions;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
use std::io::{Error, ErrorKind, Write};
use std::path::Path;
use std::{env, fs};
#[cfg(unix)]
use std::os::unix::fs::OpenOptionsExt;
use aes_gcm::{Aes256Gcm, Key, Nonce};
use aes_gcm::aead::{Aead, KeyInit};

use thiserror::Error;

/// Enumeration of possible cryptographic errors.
#[derive(Error, Debug)]
pub enum CryptoError {
    /// Represents errors related to Argon2 key derivation.
    #[error("Argon2 error: {0}")]
    Argon2Error(String),
    /// Represents errors during encryption.
    #[error("Encryption error: {0}")]
    EncryptionError(String),
    /// Represents errors during decryption.
    #[error("Decryption error: {0}")]
    DecryptionError(String),
    /// Indicates that a provided key does not have the expected length.
    #[error("Invalid key length")]
    InvalidKeyLength,
    /// Indicates that a required environment variable is missing.
    #[error("Missing environment variable: PASSWORD_PEPPER")]
    MissingPepper,
    #[error("Serde error: {0}")]
    SerdeError(String),
    #[error("HMAC verification failed: {0}")]
    HmacVerificationFailed(String),
}



/// Stores the salt + the Argon2 parameters in one place.
/// We'll serialize/deserialize this to a JSON file, e.g. `salt_params.json`.
#[derive(Serialize, Deserialize)]
pub struct Argon2SaltParams {
    pub salt: [u8; 16],
    pub memory_kib: u32,
    pub iterations: u32,
    pub parallelism: u32,
    pub output_len: u32,
}

/// Writes data atomically to a file with strict file permissions (600 on Unix).
pub fn write_secure_file_atomic(path: impl AsRef<Path>, data: &[u8]) -> std::io::Result<()> {
    let path = path.as_ref();
    let tmp_path = path.with_extension("tmp");

    {
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            options.mode(0o600);
        }
        let mut file = options.open(&tmp_path)?;
        file.write_all(data)?;
        file.sync_all()?;
    }

    fs::rename(&tmp_path, path)?;

    #[cfg(unix)]
    set_permissions(path,  PermissionsExt::from_mode(0o600))?;

    #[cfg(windows)]
    set_windows_acl(path)?;

    Ok(())
}
#[cfg(windows)]
#[cfg(windows)]
fn set_windows_acl(path: &Path) -> std::io::Result<()> {
    use windows_acl::acl::ACL;
    use windows_acl::helper::{current_user, name_to_sid};

    let username = current_user().ok_or_else(|| std::io::Error::new(std::io::ErrorKind::Other, "Failed to get current user"))?;
    let sid = name_to_sid(&username, None).map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, format!("Failed to get SID: {}", e)))?;
    let path_str = path.to_str().ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidData, "Invalid path"))?;
    
    let mut acl = ACL::from_file_path(path_str, false).map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, format!("Failed to read ACL: {}", e)))?;
    
    // Full control for the current user
    // 0x1F01FF is KEY_ALL_ACCESS equivalent for files usually, but let's use a standard mask if possible or just the raw value.
    // windows-acl documentation often uses raw flags. 2032127 is generic all.
    // Let's use the `allow` method which takes (sid, inheritable, mask).
    // 0x1F01FF = FILE_ALL_ACCESS
    // 0x1F01FF = FILE_ALL_ACCESS
    let sid_ptr = sid.as_ptr() as *mut winapi::ctypes::c_void;
    acl.allow(sid_ptr, false, 0x1F01FF).map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, format!("Failed to set ACL: {}", e)))?;

    Ok(())
}

pub fn load_or_create_hmac_key(app_data_dir: &Path) -> Result<[u8; 32], CryptoError> {
    let hmac_path = app_data_dir.join("hmac.key");

    if hmac_path.exists() {
        let data = fs::read(&hmac_path)
            .map_err(|e| CryptoError::SerdeError(format!("Failed to read hmac.key: {}", e)))?;

        if data.len() != 32 {
            return Err(CryptoError::SerdeError("Invalid HMAC key length".to_string()));
        }

        let mut key = [0u8; 32];
        key.copy_from_slice(&data);
        return Ok(key);
    }

    // Generate new key
    let mut key = [0u8; 32];
    OsRng.fill_bytes(&mut key);

    // Write securely
    write_secure_file_atomic(&hmac_path, &key)
        .map_err(|e| CryptoError::SerdeError(format!("Failed to store hmac.key: {}, {}", e, &hmac_path.display())))?;

    Ok(key)
}

#[allow(dead_code)]
pub fn derive_hmac_key(master_key: &[u8]) -> [u8; 32] {
    let mut mac = <HmacSha256 as KeyInit>::new_from_slice(master_key).unwrap();

    mac.update(b"hmac signing key derivation");
    let result = mac.finalize().into_bytes();
    let mut key = [0u8; 32];
    key.copy_from_slice(&result[..32]);
    key
}

/// Used to sign config files like salt_params.json and verify_token.bin
pub fn write_signed_file(path: &Path, hmac_key: &[u8], data: &[u8]) -> Result<(), CryptoError> {
    let mut mac = <HmacSha256 as KeyInit>::new_from_slice(hmac_key).unwrap();
    mac.update(data);
    let signature = mac.finalize().into_bytes();
    let mut signed_blob = Vec::with_capacity(32 + data.len());
    signed_blob.extend_from_slice(&signature);
    signed_blob.extend_from_slice(data);
    write_secure_file_atomic(path, &signed_blob)
        .map_err(|e| CryptoError::SerdeError(e.to_string()))?;
    Ok(())
}

pub fn read_signed_file(path: &Path, hmac_key: &[u8]) -> Result<Vec<u8>, CryptoError> {
    let blob = fs::read(path).map_err(|e| CryptoError::SerdeError(e.to_string()))?;
    if blob.len() < 32 {
        return Err(CryptoError::SerdeError("Signed file too short".into()));
    }
    let (signature, data) = blob.split_at(32);
    let mut mac = <HmacSha256 as KeyInit>::new_from_slice(hmac_key).unwrap();
    mac.update(data);
    mac.verify_slice(signature).map_err(|_| {
        CryptoError::HmacVerificationFailed("Signature verification failed".into())
    })?;
    Ok(data.to_vec())
}

pub fn store_salt_params(path: &Path, params: &Argon2SaltParams, app_data_dir: &Path) -> Result<(), CryptoError> {
    let data = serde_json::to_vec_pretty(params).map_err(|e| CryptoError::SerdeError(e.to_string()))?;
    let hmac_key = load_or_create_hmac_key(app_data_dir).map_err(|e| CryptoError::SerdeError(e.to_string()))?;
    write_signed_file(path, &hmac_key, &data)?;
    Ok(())
}

pub fn load_signed_salt_params(path: &Path, app_data_dir:  &Path) -> Result<Argon2SaltParams, CryptoError> {
    let hmac_key = load_or_create_hmac_key(app_data_dir).map_err(|e| CryptoError::SerdeError(e.to_string()))?;
    let raw = read_signed_file(path, &hmac_key)?;
    serde_json::from_slice(&raw).map_err(|e| CryptoError::SerdeError(e.to_string()))
}

#[allow(dead_code)]
pub fn argon2_from_params(params: &Argon2SaltParams) -> Result<Argon2<'_>, CryptoError> {
    let arg_params = Params::new(
        params.memory_kib,
        params.iterations,
        params.parallelism,
        Some(params.output_len as usize),
    ).map_err(|e| CryptoError::Argon2Error(e.to_string()))?;

    let argon2 = Argon2::new(
        Algorithm::Argon2id,
        Version::V0x13,
        arg_params
    );
    Ok(argon2)
}

/// Generates a random 32-byte pepper and returns it as a hex string.
/// Generates a random pepper (32 bytes), hex-encodes it, and stores it in your `.env` file.
/// Generates a random 32-byte pepper, hex-encodes it, and stores it in "env.txt".
pub fn generate_pepper_hex_and_store_in_env(app_data_dir: &Path) -> Result<String, Error> {
    // 1) Generate random bytes
    let mut pepper_bytes = [0u8; 32];
    OsRng.fill_bytes(&mut pepper_bytes);

    // 2) Convert to hex
    let pepper_hex = hex::encode(pepper_bytes);

    // 3) Append to (or create) the `.env` file
    let env_file_path = app_data_dir.join(".env");
    let mut options = OpenOptions::new();
    options.write(true).append(true).create(true);
    #[cfg(unix)]
    {
        options.mode(0o600);
    }
    let mut env_file = options.open(env_file_path)
        .map_err(|e| Error::new(ErrorKind::Other, format!("Cannot open .env: {}", e)))?;

    writeln!(env_file, "PASSWORD_PEPPER={}", pepper_hex)
        .map_err(|e| Error::new(ErrorKind::Other, format!("Cannot write to .env: {}", e)))?;

    Ok(pepper_hex)
}

/// Derives a 256-bit (32-byte) key from a master password and a salt using Argon2id.
///
/// This function uses the provided master password and raw salt bytes to
/// generate a key suitable for AES-256 encryption. The derived key is wrapped
/// in a `SecretVec` to help protect it in memory.
///
/// # Arguments
/// * `password` - A `SecretString` containing the master password.
/// * `salt_bytes` - A byte slice representing the salt (raw binary, not base64).
///
/// # Returns
/// - `Ok(SecretVec<u8>)` containing the 32-byte derived key on success.
/// - `Err(CryptoError::Argon2Error)` if the key derivation fails.
///
/// # Security
/// The intermediate key buffer is zeroized after use to minimize the risk of
/// sensitive data lingering in memory.
pub fn derive_master_key(
    password: &SecretString,
    salt_params: &Argon2SaltParams,
    app_data_dir: &Path,
) -> Result<SecretVec<u8>, CryptoError> {
    // 0) Check for pepper
    let pepper = match env::var("PASSWORD_PEPPER") {
        Ok(val) => val,
        Err(_) => {
            // Not found → generate a new pepper
            let pepper_hex = generate_pepper_hex_and_store_in_env(app_data_dir)
                .map_err(|e| {
                    eprintln!("Error generating pepper: {}", e);
                    CryptoError::MissingPepper
                })?;
            env::set_var("PASSWORD_PEPPER", &pepper_hex);
            pepper_hex
        }
    };

    // 1) Build Argon2 params
    let argon2_params = Params::new(
        salt_params.memory_kib,
        salt_params.iterations,
        salt_params.parallelism,
        Some(salt_params.output_len as usize),
    ).map_err(|e| CryptoError::Argon2Error(e.to_string()))?;

    // 2) Create Argon2 instance
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, argon2_params);

    // 3) Combine user pw + pepper
    let mut combined_pw = password.expose_secret().to_string();
    combined_pw.push_str(&pepper);

    // 4) Prepare output buffer
    let mut keybuffer = vec![0u8; salt_params.output_len as usize];

    // 5) Derive the key
    argon2
        .hash_password_into(combined_pw.as_bytes(), &salt_params.salt, &mut keybuffer)
        .map_err(|e| CryptoError::Argon2Error(e.to_string()))?;

    combined_pw.zeroize();

    let derived_key = SecretVec::new(keybuffer.clone());
    keybuffer.zeroize();

    Ok(derived_key)
}

/// Generates a random 16-byte salt using the operating system's RNG.
///
/// # Returns
/// A 16-byte array (`[u8; 16]`) containing random salt data.
///
/// # Example
/// ```
/// let salt = generate_salt();
/// ```
pub fn generate_salt() -> [u8; 16] {
    let mut salt = [0u8; 16];
    OsRng.fill_bytes(&mut salt);
    salt
}

/// Encrypts plaintext data using AES-256-GCM with the provided 256-bit key.
///
/// This function generates a random 12-byte nonce for each encryption
/// operation. The output is a concatenation of the nonce followed by the ciphertext.
///
/// # Arguments
/// * `key` - A byte slice containing the 256-bit key (must be 32 bytes long).
/// * `plaintext` - A byte slice containing the data to be encrypted.
///
/// # Returns
/// - `Ok(Vec<u8>)` containing the nonce concatenated with the ciphertext.
/// - `Err(CryptoError::InvalidKeyLength)` if the key is not 32 bytes long.
/// - `Err(CryptoError::EncryptionError)` if the encryption process fails.
///
/// # Example
/// ```
/// let ciphertext = encrypt_data(&key, plaintext_bytes)?;
/// ```
pub fn encrypt_data(key: &[u8], plaintext: &[u8]) -> Result<SecretVec<u8>, CryptoError> {
    if key.len() != 32 {
        return Err(CryptoError::InvalidKeyLength);
    }

    // 1) Copy the key into a local buffer so we can zeroize it.
    let mut local_key = [0u8; 32];
    local_key.copy_from_slice(key);

    // 2) Create the cipher
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&local_key));

    // 3) Generate random 12-byte nonce
    let mut nonce_bytes = [0u8; 12];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    // 4) Encrypt
    let ciphertext = cipher
        .encrypt(nonce, plaintext)
        .map_err(|e| CryptoError::EncryptionError(e.to_string()))?;

    // 5) Build output = nonce (12 bytes) + ciphertext
    let mut output = nonce_bytes.to_vec();
    output.extend_from_slice(&ciphertext);

    // 6) Zeroize ephemeral data
    nonce_bytes.zeroize();
    local_key.zeroize();

    // 7) Return as a SecretVec
    Ok(SecretVec::new(output))
}

/// Decrypts data encrypted with AES-256-GCM using the provided 256-bit key.
///
/// The input data must be formatted as a 12-byte nonce concatenated with the ciphertext.
///
/// # Arguments
/// * `key` - A byte slice containing the 256-bit key (must be 32 bytes long).
/// * `combined` - A byte slice containing the nonce and ciphertext (nonce is the first 12 bytes).
///
/// # Returns
/// - `Ok(Vec<u8>)` containing the decrypted plaintext on success.
/// - `Err(CryptoError::InvalidKeyLength)` if the key is not 32 bytes long.
/// - `Err(CryptoError::DecryptionError)` if the input data is too short or decryption fails.
///
/// # Example
/// ```
/// let plaintext = decrypt_data(&key, &combined_data)?;
/// ```
pub fn decrypt_data(key: &[u8], combined: &[u8]) -> Result<SecretVec<u8>, CryptoError> {
    if key.len() != 32 {
        return Err(CryptoError::InvalidKeyLength);
    }
    if combined.len() < 12 {
        return Err(CryptoError::DecryptionError(
            "Combined data is too short".into(),
        ));
    }

    // 1) Copy the key locally for zeroization.
    let mut local_key = [0u8; 32];
    local_key.copy_from_slice(key);

    // 2) Create the cipher
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(&local_key));

    // 3) Split out the nonce (first 12 bytes)
    let (nonce_bytes, ciphertext) = combined.split_at(12);
    let nonce = Nonce::from_slice(nonce_bytes);

    // 4) Decrypt
    let plaintext = cipher
        .decrypt(nonce, ciphertext)
        .map_err(|e| CryptoError::DecryptionError(e.to_string()))?;

    // 5) Zeroize ephemeral data
    local_key.zeroize();

    // 6) Return as a SecretVec
    Ok(SecretVec::new(plaintext))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encryption_decryption() {
        let key = [0x42u8; 32]; // 32-byte key
        let plaintext = b"Hello, World!";
        
        // Encrypt
        let encrypted = encrypt_data(&key, plaintext).expect("Encryption failed");
        
        // Decrypt
        let decrypted = decrypt_data(&key, encrypted.expose_secret()).expect("Decryption failed");
        
        assert_eq!(decrypted.expose_secret(), plaintext);
    }

    #[test]
    fn test_encryption_randomness() {
        let key = [0x42u8; 32];
        let plaintext = b"Secret Data";
        
        let enc1 = encrypt_data(&key, plaintext).unwrap();
        let enc2 = encrypt_data(&key, plaintext).unwrap();
        
        // Different nonces should produce different ciphertexts
        assert_ne!(enc1.expose_secret(), enc2.expose_secret());
    }

    #[test]
    fn test_invalid_key_length() {
        let key = [0x42u8; 16]; // Too short
        let plaintext = b"test";
        
        let result = encrypt_data(&key, plaintext);
        assert!(matches!(result, Err(CryptoError::InvalidKeyLength)));
    }

    #[test]
    fn test_decryption_failure_modified_data() {
        let key = [0x42u8; 32];
        let plaintext = b"Sensitive Info";
        
        let mut encrypted = encrypt_data(&key, plaintext).unwrap().expose_secret().clone();
        
        // Tamper with the last byte
        let len = encrypted.len();
        encrypted[len - 1] ^= 0xFF;
        
        let result = decrypt_data(&key, &encrypted);
        assert!(matches!(result, Err(CryptoError::DecryptionError(_))));
    }

    #[test]
    fn test_generate_salt() {
        let salt1 = generate_salt();
        let salt2 = generate_salt();
        assert_ne!(salt1, salt2);
    }
}
