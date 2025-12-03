export interface RateLimit {
    requests: Map<string, Array<{timestamp: number}>>;
    limit: number;
    window: number;
    cleanup: () => void;
}

export const rateLimit: RateLimit;

export function isRateLimited(identifier: string): boolean;
export function generateSecureToken(): string;
export function sanitizeError(error: unknown): string;
export function secureStore(key: string, value: string): Promise<boolean>;
export function secureRetrieve(key: string): Promise<string | null>;
export function secureClear(obj: any): void;

export interface BufferLimits {
    MAX_BUFFER_SIZE: number;
    MAX_MESSAGE_SIZE: number;
    MAX_FIELD_LENGTH: number;
}

export const BUFFER_LIMITS: BufferLimits;

export function isBufferSafe(buffer: string | Buffer, type?: 'message' | 'field' | 'default'): boolean;
export function verifyIntegrity(data: string | Buffer, signature: string, publicKey: string): boolean;
export function logSecurityEvent(event: string, details: Record<string, unknown>): void;
export function calculateChecksum(data: string | Buffer): string;

export interface EncryptionResult {
    encrypted: string;
    iv: string;
    authTag: string;
}

export function encrypt(data: string, key: Buffer): EncryptionResult | null;
export function decrypt(encrypted: string, key: Buffer, iv: string, authTag: string): string | null; 