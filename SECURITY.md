# Security Policy

## Overview

Password Manager Rust Electron is designed with a "Local-First" and "Security-First" philosophy. We prioritize the privacy and security of your data above all else. This document outlines our security architecture, encryption standards, and threat model.

## Encryption Standards

We use industry-standard cryptographic algorithms to secure your data:

*   **Data Encryption**: AES-256-GCM (Galois/Counter Mode). This provides both confidentiality and data integrity.
*   **Key Derivation**: Argon2id. We use this memory-hard function to derive your encryption key from your master password, making it highly resistant to brute-force and GPU-based attacks.
*   **Token Generation**: Cryptographically secure random number generation for IPC tokens.

## Architecture & Data Flow

1.  **Master Password**: Your master password is **never** stored on disk. It is used only in memory to derive the encryption key.
2.  **Key Management**:
    *   The derived master key is held in protected memory using the `secrecy` crate (Rust) to prevent accidental logging or swapping to disk.
    *   The key is dropped from memory immediately when the vault is locked.
3.  **Database**:
    *   All sensitive fields (passwords) are encrypted before being written to the SQLite database.
    *   The database file itself resides locally on your device.

## IPC Security (Browser Extension)

Communication between the Browser Extension and the Desktop Application is secured via a local Unix Domain Socket (macOS/Linux) or Named Pipe (Windows).

*   **Authentication**: All requests must include a valid, randomly generated `auth_token`.
*   **Token Storage**: The auth token is stored securely in the system keychain (using `keytar`), not in a file.
*   **Rate Limiting**: The IPC server implements rate limiting to prevent abuse.
*   **Input Validation**: All incoming messages are strictly validated against a JSON schema.

### Native Messaging Host

The browser extension communicates with the desktop application via a Native Messaging Host. This host:
1.  Authenticates using the shared `SECRET_TOKEN` retrieved from the system keychain.
2.  **Fails safely**: If the token is missing or invalid, the host refuses to start, preventing unauthorized access.
3.  **Sanitized Logging**: No sensitive data (tokens, passwords) is logged to stdout/stderr.

## Threat Model

### What we protect against:
*   **Database Theft**: If an attacker steals your database file, they cannot read your passwords without your master password.
*   **Network Attacks**: Your passwords are never sent over the network (except when you explicitly sync/backup, if configured).
*   **Memory Dumps**: We use memory protection techniques to minimize the risk of keys being recovered from RAM dumps (though no defense is perfect against a compromised OS).

### What is NOT covered:
*   **Compromised Device**: If your computer is infected with malware (keyloggers, screen recorders), your master password could be captured when you type it.
*   **Weak Master Password**: The security of your vault depends entirely on the strength of your master password.

## Reporting Vulnerabilities

If you discover a security vulnerability, please report it privately to the maintainers. Do **NOT** open a public issue.

**Email**: hou-12@outlook.fr
