const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const platform = os.platform();
const rustBackendDir = path.join(__dirname, '..', 'rust-backend');
const targetDir = path.join(rustBackendDir, 'target', 'release');

console.log(`Building Rust backend for platform: ${platform}`);

try {
    // 1. Clean and Build
    console.log('Running cargo clean...');
    execSync('cargo clean', { cwd: rustBackendDir, stdio: 'inherit' });

    console.log('Running cargo build --release...');
    execSync('cargo build --release', { cwd: rustBackendDir, stdio: 'inherit' });

    // 2. Identify Source Binary
    let sourceBinary;
    if (platform === 'win32') {
        sourceBinary = 'rust_backend.dll';
    } else if (platform === 'darwin') {
        sourceBinary = 'librust_backend.dylib';
    } else {
        // Linux and others
        sourceBinary = 'librust_backend.so';
    }

    const sourcePath = path.join(targetDir, sourceBinary);
    const destPath = path.join(targetDir, 'rust_backend.node');

    // 3. Move/Rename Binary
    if (fs.existsSync(sourcePath)) {
        console.log(`Renaming ${sourceBinary} to rust_backend.node...`);
        fs.copyFileSync(sourcePath, destPath);
        // Optional: remove original if you want strictly 'mv' behavior, but copy is safer
        fs.unlinkSync(sourcePath);
        console.log('Build successful!');
    } else {
        console.error(`Error: Expected binary not found at ${sourcePath}`);
        process.exit(1);
    }

} catch (error) {
    console.error('Build failed:', error.message);
    process.exit(1);
}
