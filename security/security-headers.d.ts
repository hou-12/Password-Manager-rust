import { BrowserWindow } from 'electron';

export interface SecurityHeaders {
    'Content-Security-Policy': string;
    'X-Content-Type-Options': string;
    'X-Frame-Options': string;
    'X-XSS-Protection': string;
    'Referrer-Policy': string;
    'Strict-Transport-Security': string;
    'Permissions-Policy': string;
}

export const securityHeaders: SecurityHeaders;

export interface ElectronWebPreferences {
    nodeIntegration: boolean;
    contextIsolation: boolean;
    sandbox: boolean;
    webSecurity: boolean;
    allowRunningInsecureContent: boolean;
    experimentalFeatures: boolean;
}

export const electronWebPreferences: ElectronWebPreferences;

export function applySecurityHeaders(win: BrowserWindow): void; 