const { app, BrowserWindow, ipcMain } = require('electron');
import type { BrowserWindow as BrowserWindowType } from 'electron';

import { fileURLToPath } from 'url';
import tldjs from 'tldjs';

import rustBackendProxy, { init as initRustBackend } from './rust-backend-wrapper.js';
const rustBackend = rustBackendProxy as any;

import * as path from 'path';
import * as net from 'net';
import * as os from 'os';
import Ajv from 'ajv';
import * as fs from 'fs';
import {
    sanitizeError,
    secureStore,
    secureRetrieve,
    secureClear,
    logSecurityEvent,
    generateSecureToken,
    isValidTokenFormat,
    BUFFER_LIMITS,
    Logger
} from './src/security/security-utils.js';
import { securityHeaders, applySecurityHeaders, electronWebPreferences } from './src/security/security-headers.js';
import { isRateLimited } from "./src/security/security-utils.js";

app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('disable-features', 'Vulkan,SharedArrayBuffer,CrossOriginOpenerPolicy');
app.disableHardwareAcceleration();

const dbDir = path.join(app.getPath('userData'));
const dbPath = path.join(dbDir, 'password_manager.db');
initRustBackend(dbPath);

app.on('will-quit', () => {
    const tokenPath = path.join(dbDir, '.ipc_token');
    if (fs.existsSync(tokenPath)) {
        try {
            fs.unlinkSync(tokenPath);
            Logger.info('Secure token file cleaned up.');
        } catch (e) {
            Logger.error('Failed to clean up token file:', e);
        }
    }
});

let mainWindow: BrowserWindowType | null = null;
let openedFromExtension = false;

import * as keytar from 'keytar';

const SERVICE_NAME = 'PasswordManagerApp';
const ACCOUNT_NAME = 'ipc_secret_token';
let SECRET_TOKEN: string;

async function rotateToken() {
    try {
        const oldToken = SECRET_TOKEN;
        SECRET_TOKEN = generateSecureToken();
        Logger.info(`[RotateToken] Generated new token. Length: ${SECRET_TOKEN.length}`);

        await keytar.deletePassword(SERVICE_NAME, ACCOUNT_NAME);
        await keytar.setPassword(SERVICE_NAME, ACCOUNT_NAME, SECRET_TOKEN);

        const check = await keytar.getPassword(SERVICE_NAME, ACCOUNT_NAME);
        Logger.debug(`[RotateToken] Verification read. Match? ${check === SECRET_TOKEN}`);

        if (check !== SECRET_TOKEN) {
            Logger.error('[RotateToken] MISMATCH! Token verification failed.');
        }

        logSecurityEvent('token-rotated', { length: SECRET_TOKEN.length });
    } catch (e) {
        Logger.error('[RotateToken] Failed to rotate token:', e);
    }
}

async function initSecretToken() {
    try {
        const existingToken = await keytar.getPassword(SERVICE_NAME, ACCOUNT_NAME);

        if (existingToken && isValidTokenFormat(existingToken)) {
            SECRET_TOKEN = existingToken;
        } else {
            await rotateToken();
        }
    } catch (err) {
        Logger.error('Failed to initialize secret token:', err);
        throw new Error('Critical error: could not initialize secure token');
    }
}

interface IpcRequest {
    token: string;
    action: 'isLocked' | 'getCredentials' | 'openUnlockWindow' | 'minimizeWindow' | 'savePassword';
    domain?: string;
    origin?: string;
    url?: string;
    username?: string;
    password?: string;
}

interface IpcResponse {
    success: boolean;
    error?: string;
    data?: unknown;
    message?: string;
    isLocked?: boolean;
    type: string;
    timestamp: number;
}

const createWindow = () => {
    mainWindow = new BrowserWindow({
        width: 800,
        height: 600,
        webPreferences: {
            ...electronWebPreferences,
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            allowRunningInsecureContent: false
        },
        show: false,
        backgroundColor: '#ffffff',
        autoHideMenuBar: true,
        minimizable: true,
        fullscreenable: false,
        maximizable: false
    });

    if (mainWindow) {
        applySecurityHeaders(mainWindow);
        mainWindow.loadFile(path.join(__dirname, '..', 'dist_electron', 'frontend', 'index.html'));

        mainWindow.once('ready-to-show', () => {
            mainWindow?.show();
        });

        mainWindow.webContents.on('will-navigate', (event, url) => {
            event.preventDefault();
            logSecurityEvent('navigation-blocked', { url });
        });

        mainWindow.webContents.setWindowOpenHandler(() => {
            return { action: 'deny' };
        });
    }
};

const socketPath = path.join(os.tmpdir(), 'password_manager.sock');

if (fs.existsSync(socketPath)) fs.unlinkSync(socketPath);

const ajv = new Ajv();
const schema = {
    type: 'object',
    properties: {
        id: { type: 'number', nullable: true },
        token: { type: 'string', minLength: 32, maxLength: 256 },
        action: { type: 'string', enum: ['isLocked', 'getCredentials', 'openUnlockWindow', 'minimizeWindow', 'savePassword'] },
        domain: { type: 'string', nullable: true },
        origin: { type: 'string', nullable: true },
        url: { type: 'string', nullable: true },
        username: { type: 'string', nullable: true },
        password: { type: 'string', nullable: true },
        timestamp: { type: 'number', nullable: true },
        signature: { type: 'string', nullable: true }
    },
    required: ['token', 'action'],
    additionalProperties: false
};

const validate = ajv.compile(schema);

const connectedSockets = new Set<net.Socket>();

function startIpcServer() {
    const server = net.createServer((socket) => {
        connectedSockets.add(socket);

        let buffer = Buffer.alloc(0);
        const socketId = `${socket.remoteAddress || 'unknown'}:${socket.remotePort || 'unknown'} `;
        let isProcessing = false;
        let messageLength: number | null = null;
        const HEADER_SIZE = 4;

        socket.on('data', (chunk) => {
            try {
                if (isRateLimited(socketId)) {
                    sendResponse(socket, { success: false, error: 'Rate limit exceeded' });
                    logSecurityEvent('rate-limit-exceeded', { socketId });
                    return;
                }

                buffer = Buffer.concat([buffer, chunk]);

                while (true) {
                    if (!messageLength && buffer.length >= HEADER_SIZE) {
                        messageLength = buffer.readUInt32LE(0);

                        if (messageLength > BUFFER_LIMITS.MAX_MESSAGE_SIZE) {
                            sendResponse(socket, { success: false, error: 'Message too large' });
                            logSecurityEvent('buffer-overflow-attempt', { socketId, size: messageLength });
                            socket.destroy();
                            return;
                        }
                    }

                    if (messageLength && buffer.length >= HEADER_SIZE + messageLength) {
                        const messageBuffer = buffer.slice(HEADER_SIZE, HEADER_SIZE + messageLength);
                        buffer = buffer.slice(HEADER_SIZE + messageLength);
                        const currentMessageLength = messageLength;
                        messageLength = null;

                        let request: any;
                        try {
                            request = JSON.parse(messageBuffer.toString());
                        } catch {
                            logSecurityEvent('malformed-request', { socketId });
                            sendResponse(socket, { success: false, error: 'Malformed JSON' });
                            continue;
                        }

                        if (!validate(request)) {
                            logSecurityEvent('schema-invalid', { socketId, errors: validate.errors });
                            sendResponse(socket, { success: false, error: 'Invalid request format' });
                            continue;
                        }

                        if (!request.token || request.token !== SECRET_TOKEN) {
                            if (isRateLimited(socketId + ':auth', 100, 60000)) {
                                sendResponse(socket, { success: false, error: 'Too many failed authentication attempts', id: request.id });
                                socket.destroy();
                                logSecurityEvent('brute-force-attempt', { socketId });
                                return;
                            }

                            sendResponse(socket, { success: false, error: 'Unauthorized access', id: request.id });
                            logSecurityEvent('unauthorized-ipc-access', { socketId, domain: request.domain || 'N/A' });
                            continue;
                        }

                        handleRequest(request).then(response => {
                            if (request.id !== undefined) {
                                (response as any).id = request.id;
                            }
                            sendResponse(socket, response);
                            secureClear(response);
                        });
                    } else {
                        break;
                    }
                }
            } catch (error: any) {
                sendResponse(socket, { success: false, error: sanitizeError(error.message) });
                logSecurityEvent('ipc-error', { socketId, error: sanitizeError(error.message) });
            }
        });
        socket.on('error', (err) => {
            Logger.error('Socket error:', err);
            logSecurityEvent('socket-error', { socketId, error: sanitizeError(err.message) });
        });

        socket.on('end', () => {
            secureClear(buffer);
            connectedSockets.delete(socket);
        });

        socket.on('close', () => {
            secureClear(buffer);
            connectedSockets.delete(socket);
        });
    });

    server.on('error', (err) => {
        Logger.error('Server error:', err);
        logSecurityEvent('server-error', { error: sanitizeError(err.message) });
    });

    server.listen(socketPath, () => {
        fs.chmodSync(socketPath, 0o600);
        if (process.env.NODE_ENV === 'development') {
            Logger.info(`Secure IPC server listening on ${socketPath} `);
        }
    });

    return server;
}

/**
 * Helper function to send a response with proper message framing
 */
function sendResponse(socket: net.Socket, response: unknown) {
    try {
        const responseStr = JSON.stringify(response);
        const responseBuffer = Buffer.from(responseStr);
        const lengthBuffer = Buffer.alloc(4);
        lengthBuffer.writeUInt32LE(responseBuffer.length, 0);
        socket.write(lengthBuffer);
        socket.write(responseBuffer);
    } catch (error) {
        Logger.error('Error sending response:', error);
        try {
            const errorResponse = { success: false, error: 'Failed to send response' };
            const errorStr = JSON.stringify(errorResponse);
            const errorBuffer = Buffer.from(errorStr);
            const lengthBuffer = Buffer.alloc(4);
            lengthBuffer.writeUInt32LE(errorBuffer.length, 0);
            socket.write(lengthBuffer);
            socket.write(errorBuffer);
        } catch (e) {
            Logger.error('Failed to send error response:', e);
        }
    }
}

async function handleRequest(req: IpcRequest): Promise<IpcResponse> {
    logSecurityEvent('request-received', { action: req.action });

    try {
        switch (req.action) {
            case 'isLocked':
                const locked = rustBackend.isLocked();
                return {
                    success: true,
                    isLocked: locked,
                    message: 'Vault status retrieved',
                    type: 'vaultStatusChanged',
                    timestamp: Date.now()
                };

            case 'getCredentials':
                if (!req.domain) {
                    throw new Error('Domain is required');
                }
                if (rustBackend.isLocked()) {
                    return {
                        success: false,
                        error: 'Vault is locked',
                        type: 'vaultStatusChanged',
                        isLocked: true,
                        timestamp: Date.now()
                    };
                }
                return await handleGetCredentials(req.domain);

            case 'openUnlockWindow':
                return await handleOpenUnlockWindow(req.origin);

            case 'minimizeWindow':
                return handleMinimizeWindow();

            case 'savePassword':
                if (!req.url || !req.username || !req.password) {
                    throw new Error('URL, username, and password are required');
                }
                if (rustBackend.isLocked()) {
                    return {
                        success: false,
                        error: 'Vault is locked',
                        type: 'savePasswordError',
                        timestamp: Date.now()
                    };
                }
                try {
                    // Check for existing credentials
                    const allPasswords = rustBackend.readPasswords();
                    const normalizedTargetDomain = normalizeDomain(req.url);

                    const existingEntry = allPasswords.find((p: any) =>
                        normalizeDomain(p.url) === normalizedTargetDomain &&
                        p.username === req.username
                    );

                    if (existingEntry) {
                        const existingPassword = rustBackend.getPassword(existingEntry.id);

                        if (existingPassword === req.password) {
                            return {
                                success: true,
                                message: 'Password already exists',
                                type: 'passwordSaved',
                                timestamp: Date.now()
                            };
                        } else {
                            rustBackend.updatePassword(existingEntry.id, req.url, existingEntry.category, req.username, req.password);
                            logSecurityEvent('password-updated', { url: req.url, username: req.username, source: 'browser-extension' });

                            if (mainWindow) {
                                mainWindow.webContents.send('password-saved');
                            }

                            return {
                                success: true,
                                message: 'Password updated successfully',
                                type: 'passwordSaved',
                                timestamp: Date.now()
                            };
                        }
                    }

                    rustBackend.createPassword(req.url, 'web', req.username, req.password);
                    logSecurityEvent('password-created', { url: req.url, username: req.username, source: 'browser-extension' });

                    if (mainWindow) {
                        mainWindow.webContents.send('password-saved');
                    }

                    return {
                        success: true,
                        message: 'Password saved successfully',
                        type: 'passwordSaved',
                        timestamp: Date.now()
                    };
                } catch (error) {
                    const err = error as Error;
                    return {
                        success: false,
                        error: err.message,
                        type: 'savePasswordError',
                        timestamp: Date.now()
                    };
                }

            default:
                throw new Error('Unknown action');
        }
    } catch (error: unknown) {
        const err = error as Error;
        logSecurityEvent('request-error', {
            action: req.action,
            error: sanitizeError(err.message)
        });
        throw error;
    }
}

async function handleGetCredentials(domain: string): Promise<IpcResponse> {
    const normalizedDomain = normalizeDomain(domain);
    const allPasswords = rustBackend.readPasswords();

    for (const password of allPasswords) {
        if (normalizeDomain(password.url) === normalizedDomain) {
            const credentials = {
                username: password.username,
                password: rustBackend.getPassword(password.id)
            };

            logSecurityEvent('credentials-accessed', {
                domain: normalizedDomain,
                username: password.username
            });

            return {
                success: true,
                data: credentials,
                message: 'Credentials retrieved!',
                type: 'credentialsRetrieved',
                timestamp: Date.now()
            };
        }
    }

    return {
        success: true,
        message: 'No credentials found',
        type: 'credentialsRetrieved',
        timestamp: Date.now()
    };
}

async function handleOpenUnlockWindow(origin?: string): Promise<IpcResponse> {
    try {
        const realOrigin = new URL(mainWindow?.webContents.getURL() || '').origin;
        const allowedOrigins = ['file://', 'null', 'chrome-extension://nkenpfhpkhpebjhecnlnfkcgcmhlfncf'];

        if (!allowedOrigins.includes(realOrigin)) {
            logSecurityEvent('origin-mismatch', { realOrigin });
            return {
                success: false,
                error: 'Unauthorized origin (real)',
                type: 'unlockWindowError',
                timestamp: Date.now()
            };
        }

        openedFromExtension = origin === 'extension' || (origin ? origin.startsWith('chrome-extension://') : false);

        if (mainWindow) {
            if (mainWindow.isMinimized()) {
                mainWindow.restore();
            }
            mainWindow.show();
            mainWindow.focus();
            mainWindow.webContents.send("extensionFlag", openedFromExtension);
            return {
                success: true,
                message: 'Unlock window opened',
                type: 'unlockWindowOpened',
                timestamp: Date.now()
            };
        }

        return {
            success: false,
            error: 'Main window not available',
            type: 'unlockWindowError',
            timestamp: Date.now()
        };
    } catch (err) {
        const error = err as Error;
        logSecurityEvent('origin-check-failed', { error: sanitizeError(error.message) });
        return {
            success: false,
            error: 'Failed to validate origin',
            type: 'unlockWindowError',
            timestamp: Date.now()
        };
    }
}

function handleMinimizeWindow(): IpcResponse {
    if (mainWindow) {
        mainWindow.minimize();
        return {
            success: true,
            message: 'Window minimized',
            type: 'windowMinimized',
            timestamp: Date.now()
        };
    }
    return {
        success: false,
        error: 'Main window not available',
        type: 'windowError',
        timestamp: Date.now()
    };
}

function normalizeDomain(url: string) {
    try {
        const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
        if (!parsed.hostname) throw new Error('Invalid hostname');
        const domain = tldjs.getDomain(parsed.hostname);
        if (!domain) throw new Error('Invalid domain');
        return domain.toLowerCase();
    } catch (e) {
        Logger.warn(`Domain normalization failed for: ${url}`, e);
        throw new Error('Invalid URL');
    }
}

ipcMain.handle('rust-add', async (_event: any, a: number, b: number) => {
    return rustBackend.add(a, b);
});

ipcMain.handle(
    'create-password',
    async (_event: any, url: string, category: string, username: string, password: string) => {
        try {
            if (rustBackend.isLocked()) {
                await rustBackend.lock();
                logSecurityEvent('vault-locked', { timestamp: Date.now() });
                return { success: false, message: 'Vault is locked. Cannot perform this operation.' };
            }
            rustBackend.createPassword(url, category, username, password);
            logSecurityEvent('password-created', { url, category, username });
            return { success: true, message: 'Password added successfully!' };
        } catch (error) {
            Logger.error('Failed to add password:', error);
            const errorMessage = error instanceof Error ? error.message : String(error);
            return { success: false, message: errorMessage };
        }
    }
);

ipcMain.handle('read-passwords',
    async () => {
        try {
            if (rustBackend.isLocked()) {
                await rustBackend.lock();
                logSecurityEvent('vault-locked', { timestamp: Date.now() });
                return { success: false, message: 'Vault is locked. Cannot perform this operation.' };
            }
            const passwords = rustBackend.readPasswords();
            return { success: true, data: passwords, message: 'Passwords read successfully!' };
        } catch (error) {
            Logger.error('Failed to read passwords:', error);
            let errorMessage = 'An unknown error occurred';
            if (error instanceof Error) {
                errorMessage = error.message;
            } else if (typeof error === 'string') {
                errorMessage = error;
            }
            return { success: false, message: errorMessage };
        }
    }
);

ipcMain.handle(
    'update-password',
    async (_event: any, id: number, site?: string, category?: string, username?: string, password?: string) => {
        try {
            if (rustBackend.isLocked()) {
                await rustBackend.lock();
                logSecurityEvent('vault-locked', { timestamp: Date.now() });
                return { success: false, message: 'Vault is locked. Cannot perform this operation.' };
            }
            rustBackend.updatePassword(id, site, category, username, password);
            logSecurityEvent('password-updated', { id, site, category, username });
            return { success: true, message: 'Password updated successfully!' };
        } catch (error) {
            Logger.error('Failed to update password:', error);
            return { success: false, message: (error as Error).message || 'Unknown error' };
        }
    }
);

ipcMain.handle('delete-password',
    async (_event: any, id: number) => {
        try {
            if (rustBackend.isLocked()) {
                await rustBackend.lock();
                logSecurityEvent('vault-locked', { timestamp: Date.now() });
                return { success: false, message: 'Vault is locked. Cannot perform this operation.' };
            }
            rustBackend.deletePassword(id);
            logSecurityEvent('password-deleted', { id });
            return { success: true, message: 'Password deleted successfully!' };
        } catch (error) {
            Logger.error('Failed to delete password:', error);
            const errorMessage = error instanceof Error ? error.message : String(error);
            return { success: false, message: errorMessage };
        }
    }
);

//unlock(&self, password: String, db_path: String, timeout: i32) -> bool
ipcMain.handle('unlock', async (_event: any, password: string, timeoutMinutes: number = 5) => {
    try {
        await rustBackend.unlock(password, dbPath, timeoutMinutes);
        await rotateToken();
        logSecurityEvent('vault-unlocked', { timestamp: Date.now() });

        if (mainWindow) {
            mainWindow.webContents.send('vault-status', {
                success: true,
                message: 'Vault unlocked and ready for autofill',
                type: 'vaultUnlocked',
                timestamp: Date.now()
            });

            if (openedFromExtension) {
                mainWindow.hide();
                openedFromExtension = false;
            }
        }

        const socketResponse = {
            success: true,
            type: 'vaultStatusChanged',
            isLocked: false,
            message: 'Vault unlocked',
            timestamp: Date.now()
        };
        for (const socket of connectedSockets) {
            sendResponse(socket, socketResponse);
        }

        return { success: true, message: 'Database unlocked successfully!' };
    } catch (error) {
        Logger.error('Failed to unlock database:', error);
        return {
            success: false,
            message: 'Failed to unlock database. Please check your password.'
        };
    }
});

//set_lock_timeout(&self, timeout: i32)
ipcMain.handle('set-lock-timeout', async (_event: any, timeoutMinutes: number) => {
    try {
        await rustBackend.set_lock_timeout(timeoutMinutes);
        return { success: true, message: 'Lock timeout updated successfully!' };
    } catch (error) {
        Logger.error('Failed to update lock timeout:', error);
        return { success: false, message: 'Failed to update lock timeout' };
    }
});

ipcMain.handle('rekey-database', async (_event: any, new_password: string) => {
    try {
        if (rustBackend.isLocked()) {
            await rustBackend.lock();
            logSecurityEvent('vault-locked', { timestamp: Date.now() });
            return { success: false, message: 'Vault is locked. Cannot perform this operation.' };
        }
        await rustBackend.rekeyDatabase(new_password, dbPath);
        await rotateToken();
        return { success: true, message: 'Master Password changed successfully!' };
    } catch (error) {
        Logger.error('Failed to rekey database:', error);
        let errorMessage = 'An unknown error occurred';
        if (error instanceof Error) {
            errorMessage = error.message;
        } else if (typeof error === 'string') {
            errorMessage = error;
        }
        return { success: false, message: errorMessage };
    }
});

ipcMain.handle('lock', async () => {
    try {
        await rustBackend.lock();
        await rotateToken();
        logSecurityEvent('vault-locked', { timestamp: Date.now() });
        return { success: true, message: 'Database locked successfully!' };
    } catch (error) {
        Logger.error('Failed to lock database:', error);
        const errorMessage = error instanceof Error ? error.message : String(error);
        return { success: false, message: errorMessage };
    }
});

// Add handler for unlock event from renderer
ipcMain.on('vault-unlocked', () => {
    const response = {
        success: true,
        type: 'vaultStatusChanged',
        isLocked: false,
        message: 'Vault unlocked',
        timestamp: Date.now()
    };

    for (const socket of connectedSockets) {
        sendResponse(socket, response);
    }
});

//is_locked(&self) -> bool
ipcMain.handle('is-locked', async () => {
    try {
        return { success: true, data: rustBackend.isLocked(), message: 'Database lock status retrieved successfully!' };
    } catch (error) {
        Logger.error('Failed to check lock status:', error);
        return { success: false, message: 'Failed to check lock status' };
    }
});

//get_password(&self, id: i32) -> PasswordEntry
ipcMain.handle('get-password', async (_event: any, id: number) => {
    try {
        if (rustBackend.isLocked()) {
            return { success: false, message: 'Vault is locked' };
        }
        const password = rustBackend.getPassword(id);
        return { success: true, data: password };
    } catch (error) {
        Logger.error('Failed to get password:', error);
        return { success: false, message: 'Failed to get password' };
    }
});

ipcMain.handle('get-audit-logs', async () => {
    try {
        if (rustBackend.isLocked()) {
            return { success: false, message: 'Vault is locked' };
        }
        return { success: true, data: rustBackend.getAuditLogs() };
    } catch (error) {
        console.error('Failed to get audit logs:', error);
        return { success: false, message: (error as Error).message };
    }
});

ipcMain.handle('generate-secure-password', async (_event: any, length: number, upper: boolean, numbers: boolean, symbols: boolean) => {
    try {
        const password = rustBackend.generateSecurePassword(length, upper, numbers, symbols);
        return { success: true, data: password };
    } catch (error) {
        Logger.error('Failed to generate password:', error);
        return { success: false, message: 'Failed to generate password' };
    }
});

ipcMain.handle('import-passwords', async (_event: any, jsonData: string) => {
    try {
        if (rustBackend.isLocked()) {
            return { success: false, message: 'Vault is locked' };
        }
        const count = rustBackend.importPasswords(jsonData);
        return { success: true, message: `Imported ${count} passwords` };
    } catch (error) {
        Logger.error('Failed to import passwords:', error);
        return { success: false, message: 'Failed to import passwords' };
    }
});

ipcMain.handle('backup-database', async (_event: any, path: string) => {
    try {
        if (rustBackend.isLocked()) {
            return { success: false, message: 'Vault is locked' };
        }
        rustBackend.backupDatabase(path);
        return { success: true, message: 'Database backed up successfully' };
    } catch (error) {
        Logger.error('Failed to backup database:', error);
        return { success: false, message: 'Failed to backup database' };
    }
});

ipcMain.handle('restore-database', async (_event: any, path: string) => {
    try {
        if (rustBackend.isLocked()) {
            return { success: false, message: 'Vault is locked' };
        }
        rustBackend.restoreDatabase(path);
        return { success: true, message: 'Database restored successfully' };
    } catch (error) {
        Logger.error('Failed to restore database:', error);
        return { success: false, message: 'Failed to restore database' };
    }
});

ipcMain.handle('minimizeVaultWindow', async () => {
    try {
        if (mainWindow) {
            mainWindow.minimize();
            return { success: true, message: 'Vault window minimized' };
        } else {
            return { success: false, message: 'Main window not available' };
        }
    } catch (error) {
        console.error('Failed to minimize vault window:', error);
        let errorMessage = 'An unknown error occurred';
        if (error instanceof Error) errorMessage = error.message;
        return { success: false, message: errorMessage };
    }
});

app.whenReady().then(async () => {
    await initSecretToken();
    createWindow();
    const server = startIpcServer();

    app.on('before-quit', () => {
        if (server) server.close();
        if (fs.existsSync(socketPath)) fs.unlinkSync(socketPath);
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
    if (!mainWindow) createWindow();
});

process.on('uncaughtException', (error) => {
    logSecurityEvent('uncaught-exception', { error: sanitizeError(error.message) });
    console.error('Uncaught Exception:', sanitizeError(error.message));
});

process.on('unhandledRejection', (reason) => {
    logSecurityEvent('unhandled-rejection', {
        reason: sanitizeError(reason?.toString() || 'Unknown reason')
    });
    console.error('Unhandled Rejection:', sanitizeError(reason?.toString()));
});
