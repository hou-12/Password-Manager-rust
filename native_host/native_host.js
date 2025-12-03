#!/usr/bin/env node

/**
 * Native Messaging Host (Node.js). This script:
 * - Reads messages from stdin (the Chrome extension).
 * - Connects to the Electron-based vault via a Unix domain socket.
 * - Forwards requests with a SECRET_TOKEN for authentication.
 * - Sends the Electron app's response back to the extension via stdout.
 */

import net from 'net';
import { stdin, stdout } from 'process';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Secure Logger for Native Host
class Logger {
    static isDev = process.env.DEBUG === 'true';
    static sensitiveKeys = new Set(['password', 'token', 'secret', 'key', 'auth', 'credential']);

    static redact(obj) {
        if (typeof obj !== 'object' || obj === null) return obj;
        if (Array.isArray(obj)) return obj.map(Logger.redact);

        const newObj = {};
        for (const key in obj) {
            if (Object.prototype.hasOwnProperty.call(obj, key)) {
                if (Logger.sensitiveKeys.has(key.toLowerCase()) || key.toLowerCase().includes('token')) {
                    newObj[key] = '[REDACTED]';
                } else if (typeof obj[key] === 'object') {
                    newObj[key] = Logger.redact(obj[key]);
                } else {
                    newObj[key] = obj[key];
                }
            }
        }
        return newObj;
    }

    static debug(message, ...args) {
        // Only log debug info if explicitly enabled
        if (Logger.isDev) {
            console.error(`[DEBUG] ${message}`, ...args.map(Logger.redact));
        }
        // TEMP DEBUG: Write to file
        try {
            const logMsg = `[${new Date().toISOString()}] ${message} ${JSON.stringify(args)}\n`;
            fs.appendFileSync('/tmp/native_host_debug.log', logMsg);
        } catch (e) { }
    }

    static error(message, ...args) {
        const sanitizedArgs = args.map(arg =>
            arg instanceof Error ? arg.message : Logger.redact(arg)
        );
        console.error(`[ERROR] ${message}`, ...sanitizedArgs);
        // TEMP DEBUG: Write to file
        try {
            const logMsg = `[ERROR] [${new Date().toISOString()}] ${message} ${JSON.stringify(sanitizedArgs)}\n`;
            fs.appendFileSync('/tmp/native_host_debug.log', logMsg);
        } catch (e) { }
    }
}


// Token validation
function isValidTokenFormat(token) {
    // Expecting a 64-character hex string (32 bytes)
    return typeof token === 'string' && /^[0-9a-f]{64}$/i.test(token);
}

// Message framing constants
const HEADER_SIZE = 4;
const MAX_MESSAGE_SIZE = 1024 * 1024; // 1MB

/**
 * Send a JSON response back to the browser extension (via stdout).
 * Uses proper message framing with length prefix.
 */
function sendNativeMessage(obj) {
    try {
        const json = JSON.stringify(obj);
        const lengthBuf = Buffer.alloc(HEADER_SIZE);
        lengthBuf.writeUInt32LE(json.length, 0);
        stdout.write(lengthBuf);
        stdout.write(json);
    } catch (error) {
        Logger.error('Error sending native message:', error);
    }
}

// Generate Session Key for this process lifetime
const SESSION_KEY = crypto.randomBytes(32).toString('hex');

// Send handshake immediately upon startup
sendNativeMessage({ type: 'handshake', key: SESSION_KEY });
Logger.debug('Sent handshake with session key');

function verifySessionKey(request) {
    if (!request.key || request.key !== SESSION_KEY) {
        return false;
    }
    return true;
}

import keytar from 'keytar';

// Shared secret with Electron side - prioritize keychain
let SECRET_TOKEN = null;

const SERVICE_NAME = 'PasswordManagerApp';
const ACCOUNT_NAME = 'ipc_secret_token';

async function getToken() {
    try {
        const raw = await keytar.getPassword(SERVICE_NAME, ACCOUNT_NAME);
        if (isValidTokenFormat(raw)) {
            Logger.debug('Token loaded and verified from keychain');
            return raw;
        } else {
            if (raw) Logger.error('Token in keychain failed integrity check');
            return null;
        }
    } catch (e) {
        Logger.error('Failed to read token from keychain:', e);
        return null;
    }
}

SECRET_TOKEN = await getToken();

if (!SECRET_TOKEN) {
    Logger.error('FATAL: No SECRET_TOKEN available. Cannot start native host.');
    Logger.error('Please ensure the Electron app is running and has generated the token file.');
    process.exit(1);
}

Logger.debug(`Native Host token: ${SECRET_TOKEN ? '[LOADED]' : '[MISSING]'}`);

// The Unix domain socket path to communicate with Electron + Rust backend
const socketPath = path.join(os.tmpdir(), 'password_manager.sock');

// Connection state
let socket = null;
let isConnected = false;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;
const RECONNECT_DELAY = 500; // ms

/**
 * Create a new connection to the Electron app.
 */
/**
 * Robust Socket Client for persistent connection to Electron
 */
class SocketClient {
    constructor() {
        this.socket = null;
        this.isConnected = false;
        this.reconnectAttempts = 0;
        this.pendingRequests = new Map(); // id -> { resolve, reject, timeout }
        this.buffer = Buffer.alloc(0);
        this.messageLength = null;
        this.nextId = 1;

        this.connect();
    }

    connect() {
        if (this.socket) {
            this.socket.destroy();
        }

        if (!fs.existsSync(socketPath)) {
            Logger.error(`Socket file not found at: ${socketPath}`);
            this.isConnected = false;
            this.tryReconnect();
            return;
        }

        this.socket = net.createConnection(socketPath, () => {
            Logger.debug(`Native host connected via socket: ${socketPath}`);
            this.isConnected = true;
            this.reconnectAttempts = 0;
            this.buffer = Buffer.alloc(0);
            this.messageLength = null;
        });

        this.socket.on('data', this.onData.bind(this));

        this.socket.on('error', (err) => {
            Logger.error('Native host socket error:', err.message);
            this.isConnected = false;
            this.rejectAllPending('Socket error: ' + err.message);

            if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED') {
                sendNativeMessage({
                    success: false,
                    error: 'Vault application is not running. Please start it manually.',
                    code: 'APP_NOT_RUNNING'
                });
            }
            this.tryReconnect();
        });

        this.socket.on('close', () => {
            Logger.debug('Socket connection closed');
            this.isConnected = false;
            this.rejectAllPending('Socket closed');
            this.tryReconnect();
        });
    }

    tryReconnect() {
        if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
            Logger.error('Max reconnection attempts reached');
            return;
        }

        this.reconnectAttempts++;
        setTimeout(() => {
            if (!this.isConnected) {
                this.connect();
            }
        }, RECONNECT_DELAY * this.reconnectAttempts);
    }

    rejectAllPending(reason) {
        for (const [id, req] of this.pendingRequests) {
            clearTimeout(req.timeout);
            req.reject({ success: false, error: reason });
        }
        this.pendingRequests.clear();
    }

    onData(chunk) {
        this.buffer = Buffer.concat([this.buffer, chunk]);

        while (true) {
            if (!this.messageLength && this.buffer.length >= HEADER_SIZE) {
                this.messageLength = this.buffer.readUInt32LE(0);

                if (this.messageLength > MAX_MESSAGE_SIZE) {
                    Logger.error('Response too large:', this.messageLength);
                    // Fatal error, close connection
                    this.socket.destroy();
                    return;
                }
            }

            if (this.messageLength && this.buffer.length >= HEADER_SIZE + this.messageLength) {
                const messageBuffer = this.buffer.slice(HEADER_SIZE, HEADER_SIZE + this.messageLength);
                this.buffer = this.buffer.slice(HEADER_SIZE + this.messageLength);
                const currentLength = this.messageLength;
                this.messageLength = null;

                try {
                    const response = JSON.parse(messageBuffer.toString());
                    this.handleResponse(response);
                } catch (error) {
                    Logger.error('Error parsing response from Electron:', error);
                }
            } else {
                break; // Wait for more data
            }
        }
    }

    handleResponse(response) {
        // Check for auth failure (Global)
        if (!response.success && response.error === 'Unauthorized access') {
            Logger.debug('Authentication failed. Attempting to refresh token...');

            // If we have the ID, we can retry that specific request
            if (response.id !== undefined && this.pendingRequests.has(response.id)) {
                getToken().then(newToken => {
                    if (newToken) {
                        SECRET_TOKEN = newToken;
                        Logger.debug('Token refreshed. Retrying request:', response.id);

                        const req = this.pendingRequests.get(response.id);
                        // We don't delete from pendingRequests yet, as we are reusing the promise
                        // But we need to clear the old timeout to avoid double rejection
                        clearTimeout(req.timeout);

                        // Construct new payload with new token
                        const originalRequest = req.originalRequest;
                        // IMPORTANT: Must include the same internal ID so we can track the response
                        const payload = JSON.stringify({ ...originalRequest, id: response.id, token: SECRET_TOKEN });

                        // Reset timeout
                        req.timeout = setTimeout(() => {
                            if (this.pendingRequests.has(response.id)) {
                                this.pendingRequests.delete(response.id);
                                req.resolve({ success: false, error: 'Request timeout after retry' });
                            }
                        }, 5000);

                        // Send again
                        try {
                            const payloadBuffer = Buffer.from(payload);
                            const lengthBuffer = Buffer.alloc(HEADER_SIZE);
                            lengthBuffer.writeUInt32LE(payloadBuffer.length, 0);
                            this.socket.write(lengthBuffer);
                            this.socket.write(payloadBuffer);
                        } catch (err) {
                            // If send fails, we can't do much else
                            this.pendingRequests.delete(response.id);
                            req.resolve({ success: false, error: 'Failed to send retry request' });
                        }
                    } else {
                        Logger.error('Failed to refresh token. Cannot retry.');
                        // Fail the request
                        if (this.pendingRequests.has(response.id)) {
                            const req = this.pendingRequests.get(response.id);
                            this.pendingRequests.delete(response.id);
                            clearTimeout(req.timeout);
                            req.resolve(response); // Resolve with the original error
                        }
                    }
                });
                return; // Don't process this response further as we are retrying
            }
        }

        if (response.id !== undefined && this.pendingRequests.has(response.id)) {
            const req = this.pendingRequests.get(response.id);
            this.pendingRequests.delete(response.id);
            clearTimeout(req.timeout);
            req.resolve(response);
        } else {
            // Unsolicited message or event (e.g. vaultStatusChanged)
            // Forward to extension
            Logger.debug('Forwarding unsolicited message/event to extension:', response);
            sendNativeMessage(response);
        }
    }

    send(request) {
        return new Promise((resolve, reject) => {
            if (!this.isConnected || !this.socket) {
                this.connect();
                return resolve({ success: false, error: 'Not connected to password manager' });
            }

            const internalId = this.nextId++;
            const payload = JSON.stringify({ ...request, id: internalId, token: SECRET_TOKEN });

            // Timeout logic
            const timeout = setTimeout(() => {
                if (this.pendingRequests.has(internalId)) {
                    this.pendingRequests.delete(internalId);
                    resolve({ success: false, error: 'Request timeout' });
                }
            }, 5000);

            this.pendingRequests.set(internalId, { resolve, reject, timeout, originalRequest: request });

            try {
                const payloadBuffer = Buffer.from(payload);
                const lengthBuffer = Buffer.alloc(HEADER_SIZE);
                lengthBuffer.writeUInt32LE(payloadBuffer.length, 0);
                this.socket.write(lengthBuffer);
                this.socket.write(payloadBuffer);
            } catch (err) {
                this.pendingRequests.delete(internalId);
                clearTimeout(timeout);
                resolve({ success: false, error: 'Failed to send request' });
            }
        });
    }
}

const socketClient = new SocketClient();

/**
 * Forward a request to the Electron app and handle the response.
 */
function forwardToElectron(request) {
    return socketClient.send(request);
}

// Socket client is already initialized
// socket = createConnection();

// Handle incoming messages from the extension
let inputBuffer = Buffer.alloc(0);

stdin.on('readable', () => {
    let chunk;
    while ((chunk = stdin.read()) !== null) {
        inputBuffer = Buffer.concat([inputBuffer, chunk]);

        while (inputBuffer.length >= HEADER_SIZE) {
            const messageLength = inputBuffer.readUInt32LE(0);

            // Validate message size
            if (messageLength > MAX_MESSAGE_SIZE) {
                Logger.error('Message too large:', messageLength);
                sendNativeMessage({ success: false, error: 'Message too large' });
                inputBuffer = inputBuffer.slice(HEADER_SIZE + messageLength);
                continue;
            }

            // Wait for complete message
            if (inputBuffer.length < HEADER_SIZE + messageLength) {
                break;
            }

            // Extract and parse message
            const messageBuffer = inputBuffer.slice(HEADER_SIZE, HEADER_SIZE + messageLength);
            inputBuffer = inputBuffer.slice(HEADER_SIZE + messageLength);

            try {
                const request = JSON.parse(messageBuffer.toString());
                Logger.debug('Received request from extension:', request);

                // SECURITY: Verify Session Key
                if (!verifySessionKey(request)) {
                    Logger.error('Invalid or missing session key');
                    sendNativeMessage({ id: request.id, success: false, error: 'Security violation: Invalid session key' });
                    continue;
                }

                // Strip key and id before forwarding to Electron
                const { key, id, signature, ...cleanRequest } = request; // signature is legacy, remove it too

                forwardToElectron(cleanRequest).then(response => {
                    sendNativeMessage({ ...response, id });
                });
            } catch (error) {
                Logger.error('Error parsing request:', error);
                sendNativeMessage({ success: false, error: 'Invalid JSON in request' });
            }
        }
    }
});

// Handle process termination
process.on('SIGINT', () => {
    if (socket) socket.destroy();
    process.exit(0);
});

process.on('SIGTERM', () => {
    if (socket) socket.destroy();
    process.exit(0);
});
