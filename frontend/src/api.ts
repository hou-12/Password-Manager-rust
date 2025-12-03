// src/api.ts
import { PasswordEntry, AuditLogEntry } from './types.js';
export interface ApiResponse<T> {
    success: boolean;
    message?: string;
    data?: T;
}

export async function minimizeVaultWindow(): Promise<ApiResponse<boolean>> {
    try {
        return await window.appControls.minimizeVaultWindow();
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function onExtensionFlag(callback: (flag: boolean) => void): Promise<void> {
    window.appControls.onExtensionFlag(callback);
}

export async function unlock(masterPassword: string): Promise<ApiResponse<null>> {

    try {
        // Calls the backend’s unlock() method (exposed via preload)
        return await window.rustBackend.unlock(masterPassword);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function rekeyDatabase(newPassword: string): Promise<ApiResponse<null>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.rekeyDatabase(newPassword);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function lock(): Promise<ApiResponse<null>> {
    try {
        return await window.rustBackend.lock();
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function isLocked(): Promise<ApiResponse<boolean>> {
    try {
        return await window.rustBackend.isLocked();
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function getPassword(id: number): Promise<ApiResponse<string>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.getPassword(id);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function createPassword(
    url: string,
    category: string,
    username: string,
    password: string
): Promise<ApiResponse<null>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.createPassword(url, category, username, password);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function readPasswords(): Promise<ApiResponse<PasswordEntry[]>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.readPasswords();
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function updatePassword(
    id: number,
    url?: string,
    category?: string,
    username?: string,
    password?: string
): Promise<ApiResponse<null>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.updatePassword(id, url, category, username, password);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function deletePassword(id: number): Promise<ApiResponse<null>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.deletePassword(id);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}


export async function getAuditLogs(): Promise<ApiResponse<AuditLogEntry[]>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.getAuditLogs();
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function generateSecurePassword(length: number, upper: boolean, numbers: boolean, symbols: boolean): Promise<ApiResponse<string>> {
    try {
        return await window.rustBackend.generateSecurePassword(length, upper, numbers, symbols);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function importPasswords(jsonData: string): Promise<ApiResponse<string>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.importPasswords(jsonData);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function backupDatabase(path: string): Promise<ApiResponse<string>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.backupDatabase(path);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}

export async function restoreDatabase(path: string): Promise<ApiResponse<string>> {
    try {
        const status = await isLocked();
        if (status.data === true) return null;
        return await window.rustBackend.restoreDatabase(path);
    } catch (error: unknown) {
        let message = 'Unknown error';
        if (error instanceof Error) {
            message = error.message;
        } else if (typeof error === 'string') {
            message = error;
        }
        return { success: false, message };
    }
}
