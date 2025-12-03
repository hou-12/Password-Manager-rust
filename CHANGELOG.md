# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
-   **Secure Storage**: AES-256-GCM encryption with Argon2id key derivation.
-   **Browser Extension**: Integration for Chrome/Firefox with secure Native Messaging.
-   **Import/Export**: Support for importing/exporting passwords (JSON).
-   **Audit Logging**: Track access, updates, and security events.
-   **Password Generator**: Built-in secure password generator.
-   **Cross-Platform**: Support for Linux, Windows, and macOS.

### Changed
-   Renamed project to `password-manager-rust-electron`.
-   Improved IPC security with token-based authentication and rate limiting.

### Fixed
-   Resolved various UI glitches in the frontend.
-   Fixed build scripts for cross-platform compatibility.
