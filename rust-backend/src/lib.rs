#![deny(clippy::all)]
mod db;

use napi::Error as NapiError;
use napi::Status;
use napi_derive::napi;
use rusqlite::Connection;
use std::sync::{Arc, Mutex};
// use std::fs::{File};
use std::io::{Write};
use std::path::Path;
use std::fs;
use secrecy::{ExposeSecret, SecretString, SecretVec};
use rand::RngCore;

use dotenv::dotenv;
// use std::env;

use crate::db::operations::*;
use crate::db::schema::{initialize_database, PasswordEntry};
use crate::db::auth::MasterKey;
use crate::db::crypto::generate_salt;
use crate::db::crypto::{
    //load_or_create_salt_params,
    // argon2_from_params,
    encrypt_data,
    decrypt_data,
    derive_master_key,
    store_salt_params,
    // generate_pepper_hex_and_store_in_env,
    Argon2SaltParams,
    // CryptoError,
    // derive_hmac_key,
    load_or_create_hmac_key,
    load_signed_salt_params,
    write_signed_file,
    read_signed_file,
};

/// The Database struct wraps an SQLite connection and stores the unlocked master key.
#[napi]
pub struct Database {
    conn: Mutex<Connection>,
    master_key: Mutex<Option<Arc<SecretVec<u8>>>>,
    tamper_attempts: Mutex<u32>,
}

#[napi]
impl Database {
    /// Creates a new Database instance.
    #[napi(constructor)]
    pub fn new(db_path: String) -> Result<Self, NapiError> {
        // Load .env to ensure PASSWORD_PEPPER is available
        // This is critical for password derivation consistency
        dotenv().ok();
        
        let conn = initialize_database(&db_path).map_err(|e| {
            NapiError::new(Status::GenericFailure, format!("Failed to initialize DB: {}", e))
        })?;

        let db = Database {
            conn: Mutex::new(conn),
            master_key: Mutex::new(None),
            tamper_attempts: Mutex::new(0),
        };

        Ok(db)
    }



    /// Unlocks the database by deriving the master key from the provided master password.
    /// In production, the salt should be loaded from persistent storage.
    #[napi]
    pub fn unlock(&self, master_password: String, db_path: String) -> Result<(), NapiError> {
        // use secrecy::SecretString;

        let app_data_dir = Path::new(&db_path).parent().unwrap();
        
        // Create app_data_dir if it doesn't exist
        fs::create_dir_all(app_data_dir)
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Failed to create app data directory: {}", e)))?;

        let verify_token_path = app_data_dir.join("verify_token.bin");
        let salt_params_path = app_data_dir.join("salt_params.json");
        let _env_path = app_data_dir.join(".env");

        let secret_password = SecretString::new(master_password);
        // 1) Load or create Argon2 salt/params
        let salt_params = if salt_params_path.exists() {
            load_signed_salt_params(&salt_params_path, app_data_dir)
                .map_err(|e| NapiError::new(Status::GenericFailure, format!("Salt file invalid: {}", e)))?
        } else {
            let new_params = Argon2SaltParams {
                salt: generate_salt(),
                memory_kib: 524288,      // 512 MB
                iterations: 4,           // higher is safer
                parallelism: 2,          // match modern CPUs
                output_len: 32,
            };
            store_salt_params(&salt_params_path, &new_params, app_data_dir)
                .map_err(|e| NapiError::new(Status::GenericFailure, format!("Salt write failed: {}", e)))?;
            new_params
        };



        // 2) Derive the master key using Argon2 + pepper
        //let secret_password = SecretString::new(master_password);
        let derived_key = derive_master_key(&secret_password, &salt_params, app_data_dir)
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Failed to derive master key: {:?}", e)))?;

        let hmac_key = load_or_create_hmac_key(app_data_dir)
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("HMAC key error: {}", e)))?;
        let mk = MasterKey { key: derived_key };


        // 3) Verification token logic
        let expected_token = b"verify";

        if !verify_token_path.exists() {
            // First-time registration
            let encrypted_token = encrypt_data(mk.key.expose_secret(), expected_token)
                .map_err(|e| NapiError::new(Status::GenericFailure, format!("Encrypt token failed: {}", e)))?;
            write_signed_file(&verify_token_path, &hmac_key, encrypted_token.expose_secret())
                .map_err(|e| NapiError::new(Status::GenericFailure, format!("Token write failed: {}", e)))?;
        } else {
            // Verify existing token
            let encrypted_token = match read_signed_file(&verify_token_path, &hmac_key) {
                Ok(data) => data,
                Err(crate::db::crypto::CryptoError::HmacVerificationFailed(_)) => {
                    let mut attempts = self.tamper_attempts.lock().unwrap();
                    *attempts += 1;
                    
                    // Log tampering attempt securely
                    let file_name = verify_token_path.file_name().unwrap_or_default().to_string_lossy();
                    let _ = log_audit_event(&self.conn.lock().unwrap(), "tampering-detected", &format!("file:{}", file_name));
                    
                    return Err(NapiError::new(Status::GenericFailure, "Security Alert: Integrity check failed. Tampering detected.".to_string()));
                },
                Err(e) => return Err(NapiError::new(Status::GenericFailure, format!("Read token failed: {}", e))),
            };
            
            // Check if the token file is corrupted or empty
            if encrypted_token.len() < 16 {
                println!("Token file appears to be corrupted (too small)");
                // Delete the corrupted token
                let _ = fs::remove_file(&verify_token_path);
                return Err(NapiError::new(Status::GenericFailure, "Token file corrupted. Please restart the application.".to_string()));
            }

            let decrypted_token = decrypt_data(mk.key.expose_secret(), &encrypted_token)
                .map_err(|e| NapiError::new(Status::GenericFailure, format!("Decrypt token failed: {}", e)))?;

            use subtle::ConstantTimeEq;
            if !bool::from(decrypted_token.expose_secret().ct_eq(expected_token)) {
                return Err(NapiError::new(Status::GenericFailure, "Wrong Password. Please try again!".to_string()));
            }
        }

        // 4) Store the derived key in memory
        let mut key_guard = self.master_key.lock().unwrap();
        *key_guard = Some(Arc::new(mk.key));
        
        let _ = log_audit_event(&self.conn.lock().unwrap(), "unlock", "database");

        Ok(())
    }

    #[napi]
    pub fn lock(&self) -> Result<(), NapiError> {
        let mut key_guard = self.master_key.lock().unwrap();
        if let Some(key) = key_guard.take() {
            drop(key);
        }
        Ok(())
    }

    #[napi]
    pub fn is_locked(&self) -> bool {
        let key_guard = self.master_key.lock().unwrap();
        key_guard.is_none()
    }

    #[napi]
    pub fn rekey_database(&self, new_password: String, db_path: String) -> Result<(), napi::Error> {
        // use secrecy::{ExposeSecret, SecretString};
        use napi::Status;

        let app_data_dir = Path::new(&db_path).parent().unwrap();
        let verify_token_path = app_data_dir.join("verify_token.bin");
        let salt_params_path = app_data_dir.join("salt_params.json");
        let _env_path = app_data_dir.join(".env");


        // 1) Make sure the DB is currently unlocked.
        let old_key_arc = self.get_unlocked_key()?;

        // 2) Generate a new salt + Argon2 parameters, or however you handle them.
        let mut new_salt = [0u8; 16];
        rand::rngs::OsRng.fill_bytes(&mut new_salt);

        let new_params = Argon2SaltParams {
            salt: generate_salt(),
            memory_kib: 262144,      // 256 MB
            iterations: 4,           // higher is safer
            parallelism: 2,          // match modern CPUs
            output_len: 32,
        };

        // 3) Derive the new key
        let secret_password = SecretString::new(new_password);
        let new_key = derive_master_key(&secret_password, &new_params, app_data_dir)
            .map_err(|e| napi::Error::new(Status::GenericFailure, format!("Derive new key failed: {}", e)))?;

        // 4) We need a *mutable* handle to conn, because we'll do writes (the transaction).
        let mut conn = self.conn.lock().unwrap();
        let tx = conn.transaction()
            .map_err(|e| napi::Error::new(Status::GenericFailure, e.to_string()))?;

        //
        // --- STEP A: Read everything out of the DB into a Vec ---
        //
        let mut entries = {
            // 5) Prepare statement (borrow tx)
            let mut stmt = tx
                .prepare("SELECT id, password FROM passwords")
                .map_err(|e| napi::Error::new(Status::GenericFailure, e.to_string()))?;

            // 6) Read all rows into a local vector
            let rows_iter = stmt.query_map([], |row| {
                let id: i32 = row.get(0)?;
                let old_encrypted: Vec<u8> = row.get(1)?;
                Ok((id, old_encrypted))
            })
                .map_err(|e| napi::Error::new(Status::GenericFailure, e.to_string()))?;

            let mut temp = Vec::new();
            for row_result in rows_iter {
                let (id, old_encrypted) = row_result
                    .map_err(|e| napi::Error::new(Status::GenericFailure, e.to_string()))?;
                temp.push((id, old_encrypted));
            }

            // `stmt` goes out of scope at the end of this block
            // so the borrow on tx ends, too.
            temp
        };

        //
        // --- STEP B: Re-encrypt + Update each entry ---
        //
        for (id, old_encrypted) in entries.drain(..) {
            // Decrypt with the old key
            let decrypted = crate::db::crypto::decrypt_data(old_key_arc.expose_secret(), &old_encrypted)
                .map_err(|e| napi::Error::new(Status::GenericFailure, format!("Decrypt error: {}", e)))?;

            // Re-encrypt with the new key
            let re_encrypted = crate::db::crypto::encrypt_data(new_key.expose_secret(), decrypted.expose_secret())
                .map_err(|e| napi::Error::new(Status::GenericFailure, format!("Encrypt error: {}", e)))?;

            // Update DB record
            tx.execute(
                "UPDATE passwords SET password = ?1 WHERE id = ?2",
                rusqlite::params![re_encrypted.expose_secret().to_vec(), id],
            )
                .map_err(|e| napi::Error::new(Status::GenericFailure, format!("Failed to update row: {}", e)))?;
        }

        // 7) Commit the transaction (now that `stmt` is dropped)
        tx.commit()
            .map_err(|e| napi::Error::new(Status::GenericFailure, format!("Commit failed: {}", e)))?;

        //
        // Now you can safely do the rest of your file I/O
        // (overwriting salt_params.json, verify_token.bin, etc.).
        //
        /*
        // Overwrite verify_token.bin with the new key
        let verify_token_path = app_data_dir.join("verify_token.bin");
        let expected_token = b"verify";
        let encrypted_token = crypto::encrypt_data(new_key.expose_secret(), expected_token)
            .map_err(|e| napi::Error::new(Status::GenericFailure, format!("Encrypt verify token failed: {}", e)))?;

        write_secure_file_atomic(&verify_token_path, encrypted_token.expose_secret())
            .map_err(|e| napi::Error::new(Status::GenericFailure, format!("Failed to write new verification token: {}", e)))?;

        // Overwrite salt_params.json
        store_salt_params(&salt_params_path, &new_params)
            .map_err(|e| napi::Error::new(Status::GenericFailure, format!("Failed to store new salt params: {}", e)))?;

        // Replace the old key in memory with the new key
        let mut key_guard = self.master_key.lock().unwrap();
        *key_guard = Some(Arc::new(new_key));

        Ok(())*/

        let expected_token = b"verify";
        let new_hmac_key = load_or_create_hmac_key(app_data_dir)
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("HMAC key error: {}", e)))?;
        let encrypted_token = encrypt_data(new_key.expose_secret(), expected_token)
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Token encrypt failed: {}", e)))?;
        write_signed_file(&verify_token_path, &new_hmac_key, encrypted_token.expose_secret())
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Token write failed: {}", e)))?;
        store_salt_params(&salt_params_path, &new_params, app_data_dir)
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Salt param store failed: {}", e)))?;

        let mut key_guard = self.master_key.lock().unwrap();
        *key_guard = Some(Arc::new(new_key));
        Ok(())
    }




    /// Creates a new password entry.
    #[napi]
    pub fn create_password(
        &self,
        url: String,
        category: String,
        username: String,
        password: String,
    ) -> Result<(), NapiError> {
        let key = self.get_unlocked_key()?;
        let conn = self.conn.lock().unwrap();
        with_retry(|| Ok(create_password(&conn, key.as_ref().expose_secret().as_slice(), &url, &category, &username, &password)))
            .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))??;
        let _ = log_audit_event(&conn, "create", &url);
        Ok(())
    }

    /// Reads all password entries.
    #[napi]
    pub fn read_passwords(&self) -> Result<Vec<PasswordEntry>, NapiError> {
        let key = self.get_unlocked_key()?;
        let conn = self.conn.lock().unwrap();
        with_retry(|| Ok(read_passwords(&conn, key.as_ref().expose_secret().as_slice())))
            .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))?
    }

    /// Updates an existing password entry.
    #[napi]
    pub fn update_password(
        &self,
        id: i32,
        site: Option<String>,
        category: Option<String>,
        username: Option<String>,
        password: Option<String>,
    ) -> Result<(), NapiError> {
        let key = self.get_unlocked_key()?;
        let conn = self.conn.lock().unwrap();
        with_retry(|| Ok(update_password(&conn, id, key.as_ref().expose_secret().as_slice(), site.as_deref(), category.as_deref(), username.as_deref(), password.as_deref())))
            .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))??;
        let _ = log_audit_event(&conn, "update", &format!("id:{}", id));
        Ok(())
    }

    /// Deletes a password entry.
    #[napi]
    pub fn delete_password(&self, id: i32) -> Result<(), NapiError> {
        let conn = self.conn.lock().unwrap();
        with_retry(|| Ok(delete_password(&conn, id)))
            .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))??;
        let _ = log_audit_event(&conn, "delete", &format!("id:{}", id));
        Ok(())
    }

    /// Get a password entry by ID.
    #[napi]
    pub fn get_password(&self, id: i32) -> Result<String, NapiError> {
        let key = self.get_unlocked_key()?;
        let conn = self.conn.lock().unwrap();
        let secret_password = with_retry(|| {
            Ok(get_password(&conn, id, key.as_ref().expose_secret().as_slice()))
        })
            .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))?;
        
        let _ = log_audit_event(&conn, "access", &format!("id:{}", id));

        Ok(secret_password?.expose_secret().clone())
    }


}

/// Helper method to retrieve the unlocked master key.
impl Database {
    fn get_unlocked_key(&self) -> Result<Arc<SecretVec<u8>>, NapiError> {
        let key_guard = self.master_key.lock().unwrap();
        match &*key_guard {
            Some(key) => Ok(Arc::clone(key)),
            None => Err(NapiError::new(Status::GenericFailure, "Database not unlocked.")),
        }
    }


}

/// Retry logic for handling temporary database locks.
fn with_retry<F, T>(mut f: F) -> Result<T, rusqlite::Error>
where
    F: FnMut() -> Result<T, rusqlite::Error>,
{
    let mut retries = 5;
    loop {
        match f() {
            Ok(result) => return Ok(result),
            Err(e) if retries > 0 && e.to_string().contains("database is locked") => {
                retries -= 1;
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            Err(e) => return Err(e),
        }
    }
}


#[cfg(unix)]
use std::os::unix::fs::OpenOptionsExt;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
// use std::time::{Duration, Instant};
#[cfg(windows)]
// use windows_acl::acl::ACL;
#[cfg(windows)]
// use windows_acl::helper::{current_user, name_to_sid};

/// Atomically writes data to a file with secure permissions across all platforms.
#[cfg(unix)]
#[allow(dead_code)]
fn enforce_permissions(path: &Path) -> std::io::Result<()> {
    fs::set_permissions(path, PermissionsExt::from_mode(0o600))
}

pub fn write_secure_file_atomic(path: impl AsRef<Path>, data: &[u8]) -> std::io::Result<()> {
    let path = path.as_ref();
    let tmp_path = path.with_extension("tmp");

    {
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        options.mode(0o600);

        let mut file = options.open(&tmp_path)?;
        file.write_all(data)?;
        file.sync_all()?;
    }

    fs::rename(&tmp_path, path)?;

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
    // Full control for the current user
    let sid_ptr = sid.as_ptr() as *mut winapi::ctypes::c_void;
    acl.allow(sid_ptr, false, 0x1F01FF).map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, format!("Failed to set ACL: {}", e)))?;

    Ok(())
}

#[derive(serde::Serialize, serde::Deserialize)]
struct BackupEntry {
    url: String,
    category: String,
    username: String,
    password: String,
}

#[napi]
impl Database {
    #[napi]
    pub fn backup_database(&self, backup_path: String) -> Result<(), NapiError> {
        let key = self.get_unlocked_key()?;
        let conn = self.conn.lock().unwrap();
        
        // 1. Read all passwords (metadata)
        let entries = with_retry(|| Ok(read_passwords(&conn, key.as_ref().expose_secret().as_slice())))
            .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))??;

        let mut backup_data = Vec::new();
        for entry in entries {
            // Fetch the actual password for each entry
            let secret_pass = with_retry(|| Ok(get_password(&conn, entry.id, key.as_ref().expose_secret().as_slice())))
                 .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))??;
            
            backup_data.push(BackupEntry {
                url: entry.url,
                category: entry.category,
                username: entry.username,
                password: secret_pass.expose_secret().clone(),
            });
        }

        let json_payload = serde_json::to_string(&backup_data)
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Serialization error: {}", e)))?;

        // 2. Encrypt the JSON payload with the master key
        let encrypted_payload = encrypt_data(key.as_ref().expose_secret(), json_payload.as_bytes())
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Backup encryption failed: {}", e)))?;

        // 3. Write to file
        fs::write(&backup_path, encrypted_payload.expose_secret())
             .map_err(|e| NapiError::new(Status::GenericFailure, format!("Failed to write backup file: {}", e)))?;

        Ok(())
    }

    #[napi]
    pub fn restore_database(&self, backup_path: String) -> Result<(), NapiError> {
        let key = self.get_unlocked_key()?;
        
        // 1. Read the backup file
        let encrypted_payload = fs::read(&backup_path)
             .map_err(|e| NapiError::new(Status::GenericFailure, format!("Failed to read backup file: {}", e)))?;

        // 2. Decrypt the payload
        let decrypted_payload = decrypt_data(key.as_ref().expose_secret(), &encrypted_payload)
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Backup decryption failed: {}", e)))?;

        let backup_entries: Vec<BackupEntry> = serde_json::from_slice(decrypted_payload.expose_secret())
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Deserialization error: {}", e)))?;

        // 3. Insert into DB
        let conn = self.conn.lock().unwrap();
        
        for entry in backup_entries {
             with_retry(|| Ok(create_password(
                 &conn, 
                 key.as_ref().expose_secret().as_slice(), 
                 &entry.url, 
                 &entry.category, 
                 &entry.username, 
                 &entry.password
             )))
            .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))??;
        }

        Ok(())
    }
    #[napi]
    pub fn get_audit_logs(&self) -> Result<Vec<crate::db::schema::AuditLogEntry>, NapiError> {
        let conn = self.conn.lock().unwrap();
        with_retry(|| Ok(get_audit_logs(&conn)))
            .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))?
    }

    #[napi]
    pub fn generate_secure_password(&self, length: u32, include_uppercase: bool, include_numbers: bool, include_symbols: bool) -> String {
        use rand::Rng;
        use rand::seq::SliceRandom;
        let mut rng = rand::thread_rng();
        
        let mut password_chars = Vec::new();
        let mut charset = b"abcdefghijklmnopqrstuvwxyz".to_vec();
        
        // Guaranteed characters
        if include_uppercase {
            let upper = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ";
            charset.extend_from_slice(upper);
            password_chars.push(upper[rng.gen_range(0..upper.len())] as char);
        }
        if include_numbers {
            let nums = b"0123456789";
            charset.extend_from_slice(nums);
            password_chars.push(nums[rng.gen_range(0..nums.len())] as char);
        }
        if include_symbols {
            let syms = b"!@#$%^&*()_+-=[]{}|;:,.<>?";
            charset.extend_from_slice(syms);
            password_chars.push(syms[rng.gen_range(0..syms.len())] as char);
        }

        // Fill the rest
        while password_chars.len() < length as usize {
            let idx = rng.gen_range(0..charset.len());
            password_chars.push(charset[idx] as char);
        }

        // Shuffle to randomize positions of guaranteed characters
        password_chars.shuffle(&mut rng);

        password_chars.into_iter().collect()
    }

    #[napi]
    pub fn import_passwords(&self, json_data: String) -> Result<u32, NapiError> {
        let key = self.get_unlocked_key()?;
        let conn = self.conn.lock().unwrap();
        
        // Expecting a list of BackupEntry-like objects
        let entries: Vec<BackupEntry> = serde_json::from_str(&json_data)
            .map_err(|e| NapiError::new(Status::GenericFailure, format!("Invalid JSON: {}", e)))?;

        let mut count = 0;
        for entry in entries {
             with_retry(|| Ok(create_password(
                 &conn, 
                 key.as_ref().expose_secret().as_slice(), 
                 &entry.url, 
                 &entry.category, 
                 &entry.username, 
                 &entry.password
             )))
            .map_err(|e| NapiError::new(Status::GenericFailure, e.to_string()))??;
            count += 1;
        }
        
        let _ = log_audit_event(&conn, "import", &format!("Imported {} passwords", count));
        Ok(count)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_database_flow() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("test.db");
        let db_path_str = db_path.to_str().unwrap().to_string();

        let db = Database::new(db_path_str.clone()).unwrap();
        
        // 1. Unlock (creates new DB)
        let master_pass = "secure_password".to_string();
        db.unlock(master_pass.clone(), db_path_str.clone()).unwrap();
        assert!(!db.is_locked());

        // 2. Create Password
        db.create_password(
            "example.com".to_string(),
            "Social".to_string(),
            "user@example.com".to_string(),
            "password123".to_string()
        ).unwrap();

        // 3. Read Passwords
        let entries = db.read_passwords().unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].url, "example.com");

        // 4. Get Password (decrypt)
        let pass = db.get_password(entries[0].id).unwrap();
        assert_eq!(pass, "password123");

        // 5. Backup
        let backup_path = dir.path().join("backup.enc");
        db.backup_database(backup_path.to_str().unwrap().to_string()).unwrap();

        // 6. Delete Password
        db.delete_password(entries[0].id).unwrap();
        let entries_after_delete = db.read_passwords().unwrap();
        assert_eq!(entries_after_delete.len(), 0);

        // 7. Restore
        db.restore_database(backup_path.to_str().unwrap().to_string()).unwrap();
        let entries_restored = db.read_passwords().unwrap();
        assert_eq!(entries_restored.len(), 1);
        assert_eq!(entries_restored[0].url, "example.com");
        
        let restored_pass = db.get_password(entries_restored[0].id).unwrap();
        assert_eq!(restored_pass, "password123");

        // 8. Audit Logs
        let logs = db.get_audit_logs().unwrap();
        assert!(logs.len() > 0); // Should have logs from create/delete/restore
    }

    #[test]
    fn test_password_generation() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("test_gen.db");
        let db = Database::new(db_path.to_str().unwrap().to_string()).unwrap();
        
        let password = db.generate_secure_password(16, true, true, true);
        assert_eq!(password.len(), 16);
        // Check complexity
        assert!(password.chars().any(|c| c.is_uppercase()));
        assert!(password.chars().any(|c| c.is_numeric()));
        assert!(password.chars().any(|c| !c.is_alphanumeric()));
    }

    #[test]
    fn test_lock_behavior() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("test_lock.db");
        let db_path_str = db_path.to_str().unwrap().to_string();
        let db = Database::new(db_path_str.clone()).unwrap();

        // Unlock
        db.unlock("pass".to_string(), db_path_str.clone()).unwrap();
        assert!(!db.is_locked());

        // Lock
        db.lock().unwrap();
        assert!(db.is_locked());

        // Try to read passwords while locked (should fail)
        let result = db.read_passwords();
        assert!(result.is_err());
    }
}
