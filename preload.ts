const { contextBridge, ipcRenderer } = require('electron');

// console.log('Preload script loaded');

// Expose the API to the renderer
contextBridge.exposeInMainWorld('rustBackend', {
    add: (a: number, b: number) => ipcRenderer.invoke('rust-add', a, b),
    createPassword: (url: string, category: string, username: string, password: string) =>
        ipcRenderer.invoke('create-password', url, category, username, password),
    readPasswords: () => ipcRenderer.invoke('read-passwords'),
    updatePassword: (
        id: number,
        site?: string,
        category?: string,
        username?: string,
        password?: string
    ) => ipcRenderer.invoke('update-password', id, site, category, username, password),
    deletePassword: (id: number) => ipcRenderer.invoke('delete-password', id),
    unlock: (password: string, timeout: number) =>
        ipcRenderer.invoke('unlock', password),
    rekeyDatabase: (new_password: string, db_path: string) => ipcRenderer.invoke('rekey-database', new_password, db_path),
    lock: () => ipcRenderer.invoke('lock'),
    getPassword: (id: number) => ipcRenderer.invoke('get-password', id),
    isLocked: () => ipcRenderer.invoke('is-locked'),
    getAuditLogs: () => ipcRenderer.invoke('get-audit-logs'),
    generateSecurePassword: (length: number, upper: boolean, numbers: boolean, symbols: boolean) =>
        ipcRenderer.invoke('generate-secure-password', length, upper, numbers, symbols),
    importPasswords: (jsonData: string) => ipcRenderer.invoke('import-passwords', jsonData),
    backupDatabase: (path: string) => ipcRenderer.invoke('backup-database', path),
    restoreDatabase: (path: string) => ipcRenderer.invoke('restore-database', path),
});

contextBridge.exposeInMainWorld('appControls', {
    minimizeVaultWindow: () => ipcRenderer.invoke('minimizeVaultWindow'),
    onExtensionFlag: (callback: (flag: boolean) => void) => {
        ipcRenderer.on("extensionFlag", (_event: any, flag: boolean) => callback(flag));
    }
});

contextBridge.exposeInMainWorld('electronAPI', {
    onPasswordSaved: (callback: () => void) => ipcRenderer.on('password-saved', () => callback())
});