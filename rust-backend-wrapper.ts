
import path from 'path';
import fs from 'fs';

const rustBackend_ = require(path.resolve(__dirname, '..', 'rust-backend', 'target', 'release', 'rust_backend.node'));

let backendInstance: any = null;

export function init(dbPath: string) {
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true, mode: 0o700 });
    }

    backendInstance = new rustBackend_.Database(dbPath);
    // backendInstance.init(dbPath); // init method does not exist
}

export async function unlockDatabase(password: string): Promise<void> {
    if (!backendInstance) throw new Error("Backend not initialized");
    try {
        throw new Error("Use rustBackend.unlock directly via default export");
    } catch (error) {
        console.error('Failed to unlock database:', error);
        throw error;
    }
}

// Proxy to forward calls to the backend instance
const proxy = new Proxy({}, {
    get(_target, prop) {
        if (!backendInstance) {
            throw new Error(`Cannot access '${String(prop)}': Backend not initialized.Call init() first.`);
        }
        const value = backendInstance[prop];
        if (typeof value === 'function') {
            return value.bind(backendInstance);
        }
        return value;
    }
});

export default proxy;