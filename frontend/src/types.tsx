export interface PasswordEntry {
    id: number;
    url: string;
    category: string;
    username: string;
    password: string;
}

export interface AuditLogEntry {
    id: number;
    action: string;
    target: string;
    timestamp: string;
}

interface ApiResponse<T> {
    success: boolean;
    message?: string;
    data?: T;
}

// Example implementation of updatePassword function in api.ts
export async function updatePassword(
    id: number,
    url?: string,
    category?: string,
    username?: string,
    password?: string
): Promise<ApiResponse<null>> {
    try {
        const response = await window.rustBackend.updatePassword(id, url, category, username, password);
        return response;
    } catch (error: any) {
        return { success: false, message: error.message || 'Error updating password' };
    }
}