use std::path::Path;
use napi_derive::napi;
use rusqlite::{Connection, Result};
use serde::Serialize;



#[napi(object)]
#[derive(Serialize)]
/// Represents a password entry.
pub struct PasswordEntry {
    pub id: i32,
    pub url: String,
    pub category: String,
    pub username: String,
}

#[napi(object)]
#[derive(Serialize)]
/// Represents an audit log entry.
pub struct AuditLogEntry {
    pub id: i32,
    pub action: String,
    pub target: String,
    pub timestamp: String,
}
/*
/// Opens (or creates) the database file and initializes the necessary table.
pub fn initialize_database() -> Result<Connection, rusqlite::Error> {

    let conn = Connection::open("password_manager.db")?;

    conn.execute(
        "CREATE TABLE IF NOT EXISTS passwords (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            url         TEXT NOT NULL,
            category    TEXT NOT NULL,
            username    TEXT NOT NULL,
            password    BLOB NOT NULL
        );",
        [],
    )?;

    // Set WAL mode (for better concurrency).
    let journal_mode: String = conn.query_row("PRAGMA journal_mode = WAL;", [], |row| row.get(0))?;
    if journal_mode.to_lowercase() != "wal" {
        return Err(rusqlite::Error::InvalidQuery); // Handle unexpected journal mode
    }

    Ok(conn)
}
*/
pub fn initialize_database<P: AsRef<Path>>(db_path: P) -> Result<Connection, rusqlite::Error> {
    Connection::open(db_path)
        .and_then(|conn| {
            conn.execute_batch(
                "CREATE TABLE IF NOT EXISTS passwords (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    url TEXT NOT NULL,
                    category TEXT NOT NULL,
                    username TEXT NOT NULL,
                    password BLOB NOT NULL
                );
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    action TEXT NOT NULL,
                    target TEXT NOT NULL,
                    timestamp TEXT NOT NULL
                );
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = FULL;
                PRAGMA secure_delete = ON;"
            )?;

            Ok(conn)
        })
}

#[allow(dead_code)]
pub fn initialize_database_in_memory() -> Result<Connection> {
    let conn = Connection::open_in_memory()?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS passwords (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            url         TEXT NOT NULL,
            category    TEXT NOT NULL,
            username    TEXT NOT NULL,
            password    BLOB NOT NULL
        );
        CREATE TABLE IF NOT EXISTS audit_logs (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            action      TEXT NOT NULL,
            target      TEXT NOT NULL,
            timestamp   TEXT NOT NULL
        );"
    )?;
    Ok(conn)
}
