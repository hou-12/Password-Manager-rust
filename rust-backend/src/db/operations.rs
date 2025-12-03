use rusqlite::{params, Connection, Result};
use crate::db::schema::PasswordEntry;
use crate::db::crypto::{encrypt_data, decrypt_data};
use napi::Error;
use napi::Status;
use secrecy::{ExposeSecret, SecretString, SecretVec};

/// Inserts a new password entry into the database.
pub fn create_password(
    conn: &Connection,
    key: &[u8],
    url: &str,
    category: &str,
    username: &str,
    password: &str,
) -> Result<(), Error> {
    let encrypted_password = encrypt_data(key, password.as_bytes())
        .map_err(|e| Error::new(Status::GenericFailure, format!("Encryption failed: {}", e)))?;

    conn.execute(
        "INSERT INTO passwords (url, category, username, password) VALUES (?1, ?2, ?3, ?4);",
        params![url, category, username, encrypted_password.expose_secret().to_vec()],
    )
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to insert: {}", e)))?;

    Ok(())
}

/// Fetches all password entries from the database and decrypts each password.
pub fn read_passwords(conn: &Connection, key: &[u8]) -> Result<Vec<PasswordEntry>, Error> {
    let mut stmt = conn
        .prepare("SELECT id, url, category, username, password FROM passwords")
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to prepare query: {}", e)))?;

    let password_iter = stmt
        .query_map([], |row| {
            let encrypted_password: Vec<u8> = row.get(4)?;
            let decrypted_bytes = decrypt_data(key, &encrypted_password)
                .map_err(|e| rusqlite::Error::FromSqlConversionFailure(
                    4,
                    rusqlite::types::Type::Blob,
                    Box::new(std::io::Error::new(std::io::ErrorKind::Other, format!("Decryption error: {}", e))),
                ))?;
            let _decrypted_password = String::from_utf8(decrypted_bytes.expose_secret().to_vec())
                .map_err(|e| rusqlite::Error::FromSqlConversionFailure(
                    4,
                    rusqlite::types::Type::Text,
                    Box::new(e),
                ))?;

            Ok(PasswordEntry {
                id: row.get(0)?,
                url: row.get(1)?,
                category: row.get(2)?,
                username: row.get(3)?,
            })
        })
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to map query: {}", e)))?;

    let mut passwords = Vec::new();
    for password in password_iter {
        passwords.push(password.map_err(|e| Error::new(Status::GenericFailure, format!("Failed to read row: {}", e)))?);
    }

    Ok(passwords)
}



/// Updates an existing password entry by ID.
pub fn update_password(
    conn: &Connection,
    id: i32,
    key: &[u8],
    site: Option<&str>,
    category: Option<&str>,
    username: Option<&str>,
    password: Option<&str>,
) -> Result<(), Error> {
    let mut stmt = conn
        .prepare("SELECT url, category, username, password FROM passwords WHERE id = ?1")
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to prepare query: {}", e)))?;

    let existing_row = stmt
        .query_row([id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Vec<u8>>(3)?,
            ))
        })
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to fetch existing row: {}", e)))?;

    let (existing_site, existing_category, existing_username, existing_encrypted_password) = existing_row;
    let site = site.unwrap_or(&existing_site);
    let category = category.unwrap_or(&existing_category);
    let username = username.unwrap_or(&existing_username);

    let encrypted_password = if let Some(new_password) = password {
        encrypt_data(key, new_password.as_bytes())
            .map_err(|e| Error::new(Status::GenericFailure, format!("Encryption failed: {}", e)))?
    } else {
        SecretVec::new(existing_encrypted_password)
    };

    conn.execute(
        "UPDATE passwords SET url = ?1, category = ?2, username = ?3, password = ?4 WHERE id = ?5;",
        params![site, category, username, encrypted_password.expose_secret().to_vec(), id],
    )
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to update: {}", e)))?;

    Ok(())
}

/// Get a password entry by ID
pub fn get_password(
    conn: &Connection,
    id: i32,
    key: &[u8],
) -> Result<SecretString, Error> {
    let mut stmt = conn
        .prepare("SELECT password FROM passwords WHERE id = ?1")
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to prepare query: {}", e)))?;

    let encrypted_password: Vec<u8> = stmt
        .query_row([id], |row| row.get(0))
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to fetch password: {}", e)))?;
    let decrypted_bytes = decrypt_data(key, &encrypted_password)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Decryption failed: {}", e)))?;
    let decrypted_password = String::from_utf8(decrypted_bytes.expose_secret().to_vec())
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to convert to string: {}", e)))?;

    Ok(SecretString::new(decrypted_password))

}



/// Deletes a password entry by ID.
pub fn delete_password(conn: &Connection, id: i32) -> Result<(), Error> {
    conn.execute("DELETE FROM passwords WHERE id = ?1;", params![id])
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to delete: {}", e)))?;
    Ok(())
}

/// Logs an audit event.
pub fn log_audit_event(conn: &Connection, action: &str, target: &str) -> Result<(), Error> {
    let timestamp = chrono::Local::now().to_rfc3339();
    conn.execute(
        "INSERT INTO audit_logs (action, target, timestamp) VALUES (?1, ?2, ?3);",
        params![action, target, timestamp],
    )
    .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to log audit event: {}", e)))?;
    Ok(())
}

/// Fetches all audit logs.
pub fn get_audit_logs(conn: &Connection) -> Result<Vec<crate::db::schema::AuditLogEntry>, Error> {
    let mut stmt = conn
        .prepare("SELECT id, action, target, timestamp FROM audit_logs ORDER BY id DESC")
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to prepare query: {}", e)))?;

    let log_iter = stmt
        .query_map([], |row| {
            Ok(crate::db::schema::AuditLogEntry {
                id: row.get(0)?,
                action: row.get(1)?,
                target: row.get(2)?,
                timestamp: row.get(3)?,
            })
        })
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to map query: {}", e)))?;

    let mut logs = Vec::new();
    for log in log_iter {
        logs.push(log.map_err(|e| Error::new(Status::GenericFailure, format!("Failed to read row: {}", e)))?);
    }

    Ok(logs)
}
