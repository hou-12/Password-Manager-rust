// src/global.d.ts

interface RustBackendResponse<T = any> {
    success: boolean;
    message: string;
    data?: T;
}

interface RustBackend {
    add(a: number, b: number): Promise<number>;
    createPassword(
        url: string,
        category: string,
        username: string,
        password: string
    ): Promise<RustBackendResponse>;
    readPasswords(): Promise<RustBackendResponse<PasswordEntry[]>>;
    updatePassword(
        id: number,
        site?: string,
        category?: string,
        username?: string,
        password?: string
    ): Promise<RustBackendResponse>;
    deletePassword(id: number): Promise<RustBackendResponse>;
    /**
     * Unlock the encrypted password database.
     * @param password Master password used for decryption.
     * @param db_path   Absolute path to the database file.
     */
    unlock(password: string, db_path: string): Promise<RustBackendResponse>;

    /**
     * Change the master password for the database.
     * @param new_password New master password.
     * @param db_path      Absolute path to the database file.
     */
    rekeyDatabase(new_password: string, db_path: string): Promise<RustBackendResponse>;
    lock(): Promise<RustBackendResponse>;
    getPassword(id: number): Promise<RustBackendResponse<string>>;
    isLocked(): Promise<RustBackendResponse<boolean>>;
}



interface appControls {
    minimizeVaultWindow(): Promise<RustBackendResponse<boolean>>;
    onExtensionFlag(callback: (flag: boolean) => void): void;
}

interface PasswordEntry {
    id: number;
    url: string;
    category: string;
    username: string;
    password: string;
}


interface Window {
    rustBackend: RustBackend;
    appControls: appControls;
}
