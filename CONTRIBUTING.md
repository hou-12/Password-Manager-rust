# Contributing to Password Manager Rust Electron

Thank you for your interest in contributing! We welcome contributions from the community.

## Prerequisites

Before you begin, ensure you have the following installed:

*   **Node.js** (v18 or higher)
*   **npm** (v9 or higher)
*   **Rust** (Latest Stable) - [Install Rust](https://rustup.rs/)
*   **C/C++ Compiler** (GCC/Clang/MSVC) - Required for building native modules.

## Project Structure

*   `main.ts` - Electron main process entry point.
*   `frontend/` - React frontend application (Renderer process).
*   `rust-backend/` - Rust crate for cryptography and database operations.
*   `browser_extension/` - Chrome/Firefox extension source code.

## Development Setup

1.  **Clone the repository**:
    ```bash
    git clone https://github.com/hou-12/passwordManager-rust-electron.git
    cd passwordManager-rust-electron
    ```

2.  **Install Dependencies**:
    ```bash
    npm install
    ```

3.  **Build the Rust Backend**:
    This compiles the Rust code into a Node.js native addon (`.node` file).
    ```bash
    npm run build:rust
    ```

4.  **Start the Application**:
    This starts the Electron app and the React dev server concurrently.
    ```bash
    npm start
    ```

## Running Tests

### Rust Backend
To run unit tests for the cryptographic and database logic:
```bash
cd rust-backend
cargo test
```

## Building for Production

To create a distributable installer/executable:

```bash
npm run build
```
Artifacts will be generated in the `dist_electron` or `release` directory depending on your OS.

## Code Style

*   **TypeScript**: We follow standard ESLint rules.
*   **Rust**: Please run `cargo fmt` before submitting PRs.

## Pull Request Process

1.  Fork the repository.
2.  Create a feature branch (`git checkout -b feature/amazing-feature`).
3.  Commit your changes.
4.  Push to the branch.
5.  Open a Pull Request.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
