import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const nativeHostPath = path.join(__dirname, 'native_host.js');
const nativeHost = spawn('node', [nativeHostPath]);

// Test message
const message = { action: 'isLocked' };
const messageStr = JSON.stringify(message);
const length = Buffer.alloc(4);
length.writeUInt32LE(messageStr.length, 0);

// Write message to native host
nativeHost.stdin.write(length);
nativeHost.stdin.write(messageStr);

// Handle response
nativeHost.stdout.on('data', (data) => {
    console.log('Response:', data.toString());
});

nativeHost.stderr.on('data', (data) => {
    console.error('Error:', data.toString());
});

// Exit after 5 seconds
setTimeout(() => {
    nativeHost.kill();
    process.exit(0);
}, 5000); 