import React, { useRef } from 'react';
import { importPasswords, backupDatabase, restoreDatabase } from '../api.js';
import { Button } from './ui/button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card.js';
import { Input } from './ui/input.js';
import { Label } from './ui/label.js';
import { toast } from 'sonner';
import { Upload, Download, FileJson } from 'lucide-react';

export function ImportExport() {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const restoreInputRef = useRef<HTMLInputElement>(null);

    const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (e) => {
            const content = e.target?.result as string;
            try {
                const response = await importPasswords(content);
                if (response.success) {
                    toast.success(response.message);
                } else {
                    toast.error(response.message || 'Import failed');
                }
            } catch (error) {
                toast.error('Failed to parse file');
            }
        };
        reader.readAsText(file);
    };

    const handleBackup = async () => {
        // In a real app, we'd probably ask the user where to save via a dialog
        // For now, let's just save to a fixed path or simulate it
        // Since we can't easily open a save dialog from renderer without IPC help for path selection
        // We'll assume the backend handles the path or we provide a default one
        // For this demo, let's ask the user for a path via prompt (not ideal but works for MVP)
        const path = prompt('Enter backup file path (absolute path):');
        if (!path) return;

        const response = await backupDatabase(path);
        if (response.success) {
            toast.success(response.message);
        } else {
            toast.error(response.message || 'Backup failed');
        }
    };

    const handleRestore = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        // We need the path, but file input gives us a File object. 
        // In Electron, File object has a 'path' property.
        const path = (file as any).path;
        if (!path) {
            toast.error('Could not determine file path');
            return;
        }

        const response = await restoreDatabase(path);
        if (response.success) {
            toast.success(response.message);
        } else {
            toast.error(response.message || 'Restore failed');
        }
    };

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>Import Passwords</CardTitle>
                    <CardDescription>Import passwords from a JSON file.</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="grid w-full max-w-sm items-center gap-1.5">
                        <Label htmlFor="import-json">JSON File</Label>
                        <Input id="import-json" type="file" accept=".json" onChange={handleImport} ref={fileInputRef} />
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Backup & Restore</CardTitle>
                    <CardDescription>Securely backup your vault or restore from a backup.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex flex-col space-y-2">
                        <Label>Backup Database</Label>
                        <Button onClick={handleBackup} variant="outline" className="w-full sm:w-auto">
                            <Download className="mr-2 h-4 w-4" /> Backup to File
                        </Button>
                    </div>

                    <div className="flex flex-col space-y-2">
                        <Label htmlFor="restore-db">Restore Database</Label>
                        <Input id="restore-db" type="file" onChange={handleRestore} ref={restoreInputRef} />
                        <p className="text-xs text-muted-foreground">Warning: This will overwrite your current vault.</p>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
