import crypto from 'crypto';
import keytar from 'keytar';

interface RequestEntry {
    timestamp: number;
}

export const rateLimit = {
    requests: new Map<string, RequestEntry[]>(),
    limit: 100,  // requests per window
    window: 60000,  // 1 minute in ms
    cleanup(): void {
        const now = Date.now();
        for (const [key, requests] of this.requests.entries()) {
            const valid = requests.filter(r => now - r.timestamp < this.window);
            if (valid.length === 0) {
                this.requests.delete(key);
            } else {
                this.requests.set(key, valid);
            }
        }
    }
};

export function isRateLimited(identifier: string, limit: number = rateLimit.limit, window: number = rateLimit.window): boolean {
    const now = Date.now();
    if (!rateLimit.requests.has(identifier)) {
        rateLimit.requests.set(identifier, [{ timestamp: now }]);
        return false;
    }

    const requests = rateLimit.requests.get(identifier) || [];
    const windowStart = now - window;
    const recentRequests = requests.filter(r => r.timestamp > windowStart);

    if (recentRequests.length >= limit) {
        return true;
    }

    recentRequests.push({ timestamp: now });
    rateLimit.requests.set(identifier, recentRequests);
    return false;
}

// Secure token generation
export function generateSecureToken(): string {
    return crypto.randomBytes(32).toString('hex');
}

// Token validation
export function isValidTokenFormat(token: string): boolean {
    // Expecting a 64-character hex string (32 bytes)
    return /^[0-9a-f]{64}$/i.test(token);
}

// Error message sanitization
const safeMessages = new Set([
    'Invalid token',
    'Rate limit exceeded',
    'Invalid request format',
    'Vault is locked',
    'Invalid credentials',
    'Session expired',
    'Operation not permitted',
    'Resource not found'
]);

export function sanitizeError(error: unknown): string {
    const message = typeof error === 'string' ? error : (error instanceof Error ? error.message : '');
    return safeMessages.has(message) ? message : 'An error occurred';
}

// Secure storage operations
export async function secureStore(key: string, value: string): Promise<boolean> {
    try {
        await keytar.setPassword('password_manager', key, value);
        return true;
    } catch (error) {
        console.error('Secure storage error:', sanitizeError(error));
        return false;
    }
}

export async function secureRetrieve(key: string): Promise<string | null> {
    try {
        return await keytar.getPassword('password_manager', key);
    } catch (error) {
        console.error('Secure retrieval error:', sanitizeError(error));
        return null;
    }
}

// Memory protection
export function secureClear(obj: any): void {
    if (typeof obj === 'string') {
        const buf = Buffer.from(obj);
        buf.fill(0);
    } else if (Array.isArray(obj)) {
        obj.forEach(item => secureClear(item));
        obj.length = 0;
    } else if (typeof obj === 'object' && obj !== null) {
        Object.keys(obj).forEach(key => {
            secureClear(obj[key]);
            delete obj[key];
        });
    }
}

// Buffer safety checks
export const BUFFER_LIMITS = {
    MAX_BUFFER_SIZE: 1024 * 1024, // 1MB
    MAX_MESSAGE_SIZE: 100 * 1024, // 100KB
    MAX_FIELD_LENGTH: 1024, // 1KB
};

export function isBufferSafe(buffer: Buffer, type: 'default' | 'message' | 'field' = 'default'): boolean {
    switch (type) {
        case 'message':
            return buffer.length <= BUFFER_LIMITS.MAX_MESSAGE_SIZE;
        case 'field':
            return buffer.length <= BUFFER_LIMITS.MAX_FIELD_LENGTH;
        default:
            return buffer.length <= BUFFER_LIMITS.MAX_BUFFER_SIZE;
    }
}

// Integrity verification
export function verifyIntegrity(data: string | Buffer, signature: string, publicKey: string): boolean {
    try {
        const verify = crypto.createVerify('SHA256');
        verify.update(data);
        return verify.verify(publicKey, signature, 'hex');
    } catch (error) {
        console.error('Integrity verification error:', sanitizeError(error));
        return false;
    }
}

// Secure Logger Implementation
export class Logger {
    private static isDev = process.env.NODE_ENV === 'development';
    private static sensitiveKeys = new Set(['password', 'token', 'secret', 'key', 'auth', 'credential']);

    private static redact(obj: any): any {
        if (typeof obj !== 'object' || obj === null) return obj;
        if (Array.isArray(obj)) return obj.map(Logger.redact);

        const newObj: any = {};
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

    static debug(message: string, ...args: any[]): void {
        if (this.isDev) {
            console.debug(`[DEBUG] ${message}`, ...args.map(Logger.redact));
        }
    }

    static info(message: string, ...args: any[]): void {
        console.info(`[INFO] ${message}`, ...args.map(Logger.redact));
    }

    static warn(message: string, ...args: any[]): void {
        console.warn(`[WARN] ${message}`, ...args.map(Logger.redact));
    }

    static error(message: string, error?: unknown): void {
        const errMsg = error instanceof Error ? error.message : String(error);
        console.error(`[ERROR] ${message}`, sanitizeError(errMsg));
        if (this.isDev && error instanceof Error && error.stack) {
            console.error(error.stack);
        }
    }
}

// Audit logging
export function logSecurityEvent(event: string, details: Record<string, unknown>): void {
    const timestamp = new Date().toISOString();
    const sanitizedDetails = JSON.stringify(Logger['redact'](details));
    console.log(`[SECURITY_AUDIT] ${timestamp} - ${event}: ${sanitizedDetails}`);
}

// Tamper detection
export function calculateChecksum(data: string | Buffer): string {
    return crypto.createHash('sha256').update(data).digest('hex');
}

// Encryption utilities
interface EncryptedResult {
    encrypted: string;
    iv: string;
    authTag: string;
}

export function encrypt(data: string, key: Buffer): EncryptedResult | null {
    try {
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
        let encrypted = cipher.update(data, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        const authTag = cipher.getAuthTag();
        return {
            encrypted,
            iv: iv.toString('hex'),
            authTag: authTag.toString('hex')
        };
    } catch (error) {
        console.error('Encryption error:', sanitizeError(error));
        return null;
    }
}

export function decrypt(encrypted: string, key: Buffer, iv: string, authTag: string): string | null {
    try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
        decipher.setAuthTag(Buffer.from(authTag, 'hex'));
        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch (error) {
        console.error('Decryption error:', sanitizeError(error));
        return null;
    }
}
