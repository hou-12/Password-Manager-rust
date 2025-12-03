#[cfg(test)]
mod tests {
    use super::super::schema::initialize_database_in_memory;
    use super::super::operations::{create_password, read_passwords, update_password, delete_password, get_password};
    use super::super::crypto::{encrypt_data, decrypt_data};
    use rusqlite::Result;
    use secrecy::ExposeSecret;

    #[test]
    fn test_crud_operations() -> Result<()> {
        // Initialize an in-memory database for testing.
        let conn = initialize_database_in_memory()?;

        let valid_key: [u8; 32] = [0; 32];
        
        // Create two password records using a hardcoded key (here, b"12345").
        create_password(&conn, &valid_key, "https://example.com", "Work", "john_doe", "password123").expect("Failed to create password");
        create_password(&conn, &valid_key, "https://example2.com", "Personal", "jane_doe", "mypassword").expect("Failed to create password");

        // Read the records back from the database.
        let passwords = read_passwords(&conn, &valid_key).expect("Failed to read passwords");
        assert_eq!(passwords.len(), 2);
        assert_eq!(passwords[0].url, "https://example.com");
        assert_eq!(passwords[1].category, "Personal");

        // Update one of the password records.
        update_password(&conn, passwords[0].id, &valid_key, None, None, None, Some("new_secure_password"))
            .expect("Failed to update the password");

        // Verify that the password was updated.
        let updated_passwords = read_passwords(&conn, &valid_key).expect("Failed to read passwords");
        // assert_eq!(updated_passwords[0].password, "new_secure_password"); // PasswordEntry doesn't have password
        let pass = get_password(&conn, updated_passwords[0].id, &valid_key).expect("Failed to get password");
        assert_eq!(pass.expose_secret(), "new_secure_password");

        // Delete one of the password records.
        delete_password(&conn, passwords[1].id).expect("Failed to delete the password");
        let final_passwords = read_passwords(&conn, &valid_key).expect("Failed to read passwords");
        assert_eq!(final_passwords.len(), 1);

        Ok(())
    }
    #[test]
    fn test_crypto_roundtrip() -> Result<(), Box<dyn std::error::Error>> {
        // Initialize any dependencies, e.g., an in-memory database connection.
        let _conn = initialize_database_in_memory()?;

        // Define your plaintext as a byte slice.
        // Using a byte string literal (`b"..."`) ensures it's a &[u8].
        let plaintext: &[u8] = b"password123";

        // Define a 256-bit (32-byte) key.
        let key: [u8; 32] = [0; 32];

        // Encrypt the plaintext.
        // Adjust the function call if your API differs (for example, error handling).
        let encrypted_data = encrypt_data(&key, plaintext)?;

        // Decrypt the encrypted data.
        // Again, adjust the call if your API is different.
        let decrypted_data = decrypt_data(&key, encrypted_data.expose_secret())?;

        // Verify that the decrypted data matches the original plaintext.
        assert_eq!(plaintext, decrypted_data.expose_secret().as_slice());

        Ok(())
    }
}