import crypto from 'crypto';
import keytar from 'keytar';

// Rate limiting implementation
export const rateLimit = {
    requests: new Map(),
    limit: 100,  // requests per window
    window: 60000,  // 1 minute in ms
    cleanup: function() {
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

export function isRateLimited(identifier) {
    const now = Date.now();
    if (!rateLimit.requests.has(identifier)) {
        rateLimit.requests.set(identifier, [{timestamp: now}]);
        return false;
    }
    
    const requests = rateLimit.requests.get(identifier);
    const windowStart = now - rateLimit.window;
    const recentRequests = requests.filter(r => r.timestamp > windowStart);
    
    if (recentRequests.length >= rateLimit.limit) {
        return true;
    }
    
    recentRequests.push({timestamp: now});
    rateLimit.requests.set(identifier, recentRequests);
    return false;
}

// Secure token generation
export function generateSecureToken() {
    return crypto.randomBytes(32).toString('hex');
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

export function sanitizeError(error) {
    if (typeof error === 'string' && safeMessages.has(error)) {
        return error;
    }
    return 'An error occurred';
}

// Secure storage operations
export async function secureStore(key, value) {
    try {
        await keytar.setPassword('password_manager', key, value);
        return true;
    } catch (error) {
        console.error('Secure storage error:', sanitizeError(error.message));
        return false;
    }
}

export async function secureRetrieve(key) {
    try {
        return await keytar.getPassword('password_manager', key);
    } catch (error) {
        console.error('Secure retrieval error:', sanitizeError(error.message));
        return null;
    }
}

// Memory protection
export function secureClear(obj) {
    if (typeof obj === 'string') {
        const buf = Buffer.from(obj);
        buf.fill(0);
        return;
    }
    if (Array.isArray(obj)) {
        obj.forEach(item => secureClear(item));
        obj.length = 0;
        return;
    }
    if (typeof obj === 'object' && obj !== null) {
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

export function isBufferSafe(buffer, type = 'default') {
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
export function verifyIntegrity(data, signature, publicKey) {
    try {
        const verify = crypto.createVerify('SHA256');
        verify.update(data);
        return verify.verify(publicKey, signature, 'hex');
    } catch (error) {
        console.error('Integrity verification error:', sanitizeError(error.message));
        return false;
    }
}

// Audit logging
export function logSecurityEvent(event, details) {
    const timestamp = new Date().toISOString();
    const sanitizedDetails = JSON.stringify(details).replace(/("password":")[^"]*"/, '$1[REDACTED]"');
    console.log(`[SECURITY_AUDIT] ${timestamp} - ${event}: ${sanitizedDetails}`);
}

// Tamper detection
export function calculateChecksum(data) {
    return crypto.createHash('sha256').update(data).digest('hex');
}

// Encryption utilities
export function encrypt(data, key) {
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
        console.error('Encryption error:', sanitizeError(error.message));
        return null;
    }
}

export function decrypt(encrypted, key, iv, authTag) {
    try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
        decipher.setAuthTag(Buffer.from(authTag, 'hex'));
        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch (error) {
        console.error('Decryption error:', sanitizeError(error.message));
        return null;
    }
} 