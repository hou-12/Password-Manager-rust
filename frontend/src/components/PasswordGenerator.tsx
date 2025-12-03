import React, { useState, useEffect } from 'react';
import { generateSecurePassword } from '../api.js';
import { Button } from './ui/button.js';
import { Input } from './ui/input.js';
import { Label } from './ui/label.js';
import { Checkbox } from './ui/checkbox.js';
import { Slider } from './ui/slider.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card.js';
import { Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import zxcvbn from 'zxcvbn';

export function PasswordGenerator() {
    const [length, setLength] = useState([16]);
    const [includeUppercase, setIncludeUppercase] = useState(true);
    const [includeNumbers, setIncludeNumbers] = useState(true);
    const [includeSymbols, setIncludeSymbols] = useState(true);
    const [generatedPassword, setGeneratedPassword] = useState('');
    const [strength, setStrength] = useState({ score: 0, feedback: { warning: '', suggestions: [] as string[] } });

    useEffect(() => {
        if (generatedPassword) {
            const result = zxcvbn(generatedPassword);
            setStrength({ score: result.score, feedback: result.feedback });
        } else {
            setStrength({ score: 0, feedback: { warning: '', suggestions: [] } });
        }
    }, [generatedPassword]);

    const handleGenerate = async () => {
        const response = await generateSecurePassword(length[0], includeUppercase, includeNumbers, includeSymbols);
        if (response.success && response.data) {
            setGeneratedPassword(response.data);
        } else {
            toast.error(response.message || 'Failed to generate password');
        }
    };

    const copyToClipboard = () => {
        if (generatedPassword) {
            navigator.clipboard.writeText(generatedPassword);
            toast.success('Password copied to clipboard');
        }
    };

    const getStrengthColor = (score: number) => {
        switch (score) {
            case 0: return 'bg-red-500';
            case 1: return 'bg-orange-500';
            case 2: return 'bg-yellow-500';
            case 3: return 'bg-lime-500';
            case 4: return 'bg-green-500';
            default: return 'bg-gray-200';
        }
    };

    const getStrengthLabel = (score: number) => {
        switch (score) {
            case 0: return 'Very Weak';
            case 1: return 'Weak';
            case 2: return 'Fair';
            case 3: return 'Good';
            case 4: return 'Strong';
            default: return '';
        }
    };

    return (
        <Card className="w-full max-w-md mx-auto">
            <CardHeader>
                <CardTitle>Password Generator</CardTitle>
                <CardDescription>Generate strong, secure passwords.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="flex items-center space-x-2">
                    <Input
                        value={generatedPassword}
                        readOnly
                        className="font-mono text-lg"
                        placeholder="Generated password"
                    />
                    <Button variant="outline" size="icon" onClick={copyToClipboard} disabled={!generatedPassword}>
                        <Copy className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" onClick={handleGenerate}>
                        <RefreshCw className="h-4 w-4" />
                    </Button>
                </div>

                {generatedPassword && (
                    <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                            <span>Strength: {getStrengthLabel(strength.score)}</span>
                        </div>
                        <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                            <div
                                className={`h-full transition-all duration-300 ${getStrengthColor(strength.score)}`}
                                style={{ width: `${(strength.score + 1) * 20}%` }}
                            />
                        </div>
                        {strength.feedback.warning && (
                            <p className="text-xs text-destructive mt-1">{strength.feedback.warning}</p>
                        )}
                    </div>
                )}

                <div className="space-y-4">
                    <div className="space-y-2">
                        <div className="flex justify-between">
                            <Label>Length: {length[0]}</Label>
                        </div>
                        <Slider
                            value={length}
                            onValueChange={setLength}
                            min={8}
                            max={64}
                            step={1}
                        />
                    </div>

                    <div className="flex items-center space-x-2">
                        <Checkbox
                            id="uppercase"
                            checked={includeUppercase}
                            onCheckedChange={(c) => setIncludeUppercase(c as boolean)}
                        />
                        <Label htmlFor="uppercase">Include Uppercase</Label>
                    </div>

                    <div className="flex items-center space-x-2">
                        <Checkbox
                            id="numbers"
                            checked={includeNumbers}
                            onCheckedChange={(c) => setIncludeNumbers(c as boolean)}
                        />
                        <Label htmlFor="numbers">Include Numbers</Label>
                    </div>

                    <div className="flex items-center space-x-2">
                        <Checkbox
                            id="symbols"
                            checked={includeSymbols}
                            onCheckedChange={(c) => setIncludeSymbols(c as boolean)}
                        />
                        <Label htmlFor="symbols">Include Symbols</Label>
                    </div>
                </div>

                <Button className="w-full" onClick={handleGenerate}>Generate Password</Button>
            </CardContent>
        </Card>
    );
}
