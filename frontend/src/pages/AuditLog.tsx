import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAuditLogs } from '../api.js';
import { AuditLogEntry } from '../types.js';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.js';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.js';
import { Button } from '../components/ui/button.js';
import { ArrowLeft } from 'lucide-react';
import { format } from 'date-fns';

export function AuditLog() {
    const navigate = useNavigate();
    const [logs, setLogs] = useState<AuditLogEntry[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadLogs();
    }, []);

    const loadLogs = async () => {
        const response = await getAuditLogs();
        if (response && response.success && response.data) {
            setLogs(response.data);
        }
        setLoading(false);
    };

    return (
        <div className="p-6 space-y-6">
            <div className="flex items-center gap-4">
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => navigate(-1)}
                    className="h-8 w-8"
                >
                    <ArrowLeft className="h-4 w-4" />
                </Button>
                <h1 className="text-2xl font-bold">Audit Log</h1>
            </div>
            <Card>
                <CardHeader>
                    <CardTitle>Security Events</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="rounded-md border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Timestamp</TableHead>
                                    <TableHead>Action</TableHead>
                                    <TableHead>Target</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow>
                                        <TableCell colSpan={3} className="text-center">Loading...</TableCell>
                                    </TableRow>
                                ) : logs.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={3} className="text-center">No logs found</TableCell>
                                    </TableRow>
                                ) : (
                                    logs.map((log) => (
                                        <TableRow key={log.id}>
                                            <TableCell className="font-mono text-xs">
                                                {format(new Date(log.timestamp), 'yyyy-MM-dd HH:mm:ss')}
                                            </TableCell>
                                            <TableCell className="font-medium capitalize">{log.action}</TableCell>
                                            <TableCell className="font-mono text-xs text-muted-foreground">{log.target}</TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
