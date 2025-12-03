# Password Manager Rust Electron

[![Build and Release](https://github.com/hou-12/passwordManager-rust-electron/actions/workflows/build.yml/badge.svg)](https://github.com/hou-12/passwordManager-rust-electron/actions/workflows/build.yml)
![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20Windows%20%7C%20macOS-lightgrey.svg)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-000000?style=flat&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-61DAFB?style=flat&logo=react&logoColor=black)
![Electron](https://img.shields.io/badge/Electron-47848F?style=flat&logo=electron&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/Tailwind-38B2AC?style=flat&logo=tailwind-css&logoColor=white)

A secure, local-first password manager built with Electron, Rust, and TypeScript.

## Overview

Password Manager Rust Electron combines the cross-platform capabilities of Electron with the performance and security of a Rust backend. It uses a local SQLite database encrypted with Argon2 and AES-GCM to store your credentials securely on your device.

## Screenshots

### Main Dashboard
![Unlock Screen](docs/screenshots/unlock-screen.png)

### Unlock Screen
![Dashboard](docs/screenshots/dashboard.png)

*Secure password management with a clean, modern interface*

## Features

-   **Secure Storage**: AES-256-GCM encryption for all passwords.
-   **Local-First**: Your data never leaves your machine.
-   **Browser Extension**: Auto-fill and save passwords directly from your browser.
-   **Cross-Platform**: Runs on Linux, Windows, and macOS (planned).
-   **Fast**: Rust backend ensures high performance for cryptographic operations.

## Architecture

```mermaid
graph TD
    subgraph "Electron App"
        UI["Frontend (React/TS)"]
        Main["Main Process (Node.js)"]
        Rust["Rust Backend (N-API)"]
        DB[("SQLite Encrypted")]
    end

    subgraph "Browser"
        Ext["Browser Extension"]
        Page["Web Page"]
    end

    Page -- "Autofill" --> Ext
    Ext -- "Native Messaging / IPC" --> Main
    UI -- "IPC" --> Main
    Main -- "N-API Calls" --> Rust
    Rust -- "SQLCipher / Argon2" --> DB
```

-   **Frontend**: Electron (TypeScript, HTML, CSS) for the UI.
-   **Backend**: Rust (via N-API) for database management and cryptography.
-   **Database**: SQLite (encrypted fields).
-   **Extension**: Chrome/Firefox extension for browser integration, communicating via Native Messaging.
-   **Documentation**:
    -   [Security Policy](SECURITY.md)
    -   [Contributing Guide](CONTRIBUTING.md)
    -   [IPC API Reference](docs/IPC_API.md)
    -   [Changelog](CHANGELOG.md)

## Getting Started

### Prerequisites

-   Node.js (v18+)
-   Rust (latest stable)
-   npm or yarn

### Installation

1.  **Clone the repository**:
    ```bash
    git clone https://github.com/hou-12/passwordManager-rust-electron.git
    cd passwordManager-rust-electron
    ```

2.  **Install dependencies**:
    ```bash
    npm install
    ```

3.  **Build the Rust backend**:
    ```bash
    npm run build:rust
    ```

4.  **Start the application**:
    ```bash
    npm start
    ```

5.  **Run Frontend Only (Dev)**:
    ```bash
    npm run run:frontend
    ```

### Browser Extension Setup

1.  Go to `chrome://extensions` in your browser.
2.  Enable "Developer mode".
3.  Click "Load unpacked" and select the `browser_extension` directory.
4.  **Important**: Run the native host installation script to enable communication between the browser and the app.
    ```bash
    cd browser_extension
    ./install_host.sh
    ```

## Development

-   **Run tests**: `cd rust-backend && cargo test`
-   **Build production**: `npm run build`

## Security

-   **Master Password**: Used to derive the encryption key. It is never stored directly.
-   **Encryption**: Argon2id for key derivation, AES-256-GCM for data encryption.
-   **Memory Safety**: Critical secrets are handled using the `secrecy` crate to prevent accidental logging or swapping.

## License

MIT
