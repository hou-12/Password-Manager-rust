/// <reference types="vite/client" />

interface RustBackend {
    add(a: number, b: number): Promise<number>;
    createPassword(url: string, category: string, username: string, password: string): Promise<{ success: boolean; message?: string }>;
    readPasswords(): Promise<{ success: boolean; data: any[]; message?: string }>;
    updatePassword(id: number, site?: string, category?: string, username?: string, password?: string): Promise<{ success: boolean; message?: string }>;
    deletePassword(id: number): Promise<{ success: boolean; message?: string }>;
    unlock(password: string): Promise<{ success: boolean; message?: string }>;
    rekeyDatabase(newPassword: string): Promise<{ success: boolean; message?: string }>;
    lock(): Promise<{ success: boolean; message?: string }>;
    isLocked(): Promise<{ success: boolean; data: boolean; message?: string }>;
    getPassword(id: number): Promise<{ success: boolean; data: string; message?: string }>;
    getAuditLogs(): Promise<{ success: boolean; data: any[]; message?: string }>;
    generateSecurePassword(length: number, upper: boolean, numbers: boolean, symbols: boolean): Promise<{ success: boolean; data: string; message?: string }>;
    importPasswords(jsonData: string): Promise<{ success: boolean; message: string }>;
    backupDatabase(path: string): Promise<{ success: boolean; message: string }>;
    restoreDatabase(path: string): Promise<{ success: boolean; message: string }>;
}

interface AppControls {
    minimizeVaultWindow(): Promise<{ success: boolean; message?: string; error?: string }>;
    onExtensionFlag(callback: (flag: boolean) => void): void;
}

interface ElectronAPI {
    onPasswordSaved(callback: () => void): void;
}

interface Window {
    rustBackend: RustBackend;
    appControls: AppControls;
    electronAPI: ElectronAPI;
}
