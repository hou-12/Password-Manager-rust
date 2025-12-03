
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Key, Save, Sun, Shield, Clock } from "lucide-react";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { useToast } from "../hooks/use-toast.js";
import { rekeyDatabase, unlock } from "../api.js";
import { ThemeToggle } from "../components/ThemeToggle.js";
import AppLogo from "../components/AppLogo.js";
import { ImportExport } from "../components/ImportExport.js";
import { PasswordGenerator } from "../components/PasswordGenerator.js";
import { FileText, Database, Wand2 } from "lucide-react";

const Settings = () => {
    const navigate = useNavigate();
    const { toast } = useToast();
    const [passwordLength, setPasswordLength] = useState("16");
    const [lockTimeout, setLockTimeout] = useState("5");
    const [clipboardTimeout, setClipboardTimeout] = useState("30");
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [isFormChanged, setIsFormChanged] = useState(false);

    useEffect(() => {
        const savedLength = localStorage.getItem("passwordLength");
        const savedLock = localStorage.getItem("lockTimeout");
        const savedClip = localStorage.getItem("clipboardTimeout");
        if (savedLength) setPasswordLength(savedLength);
        if (savedLock) setLockTimeout(savedLock);
        if (savedClip) setClipboardTimeout(savedClip);
    }, []);

    const handleFormChange = () => {
        setIsFormChanged(true);
    };



    const handleSave = () => {
        localStorage.setItem("passwordLength", passwordLength);
        localStorage.setItem("lockTimeout", lockTimeout);
        localStorage.setItem("clipboardTimeout", clipboardTimeout);
        toast({
            title: "Settings Saved",
            description: "Your preferences have been updated successfully.",
        });
        setIsFormChanged(false);
    };

    const handlePasswordChange = async (e: React.FormEvent) => {
        e.preventDefault();

        if (newPassword !== confirmPassword) {
            toast({
                title: "Error",
                description: "New passwords don't match",
                variant: "destructive",
            });
            return;
        }

        const response = await unlock(currentPassword);
        if (!response.success) {
            toast({
                title: "Error",
                description: "Current password is incorrect",
                variant: "destructive",
            });
            return;
        }

        if (newPassword.length < 8) {
            toast({
                title: "Error",
                description: "Password must be at least 8 characters long",
                variant: "destructive",
            });
            return;
        }

        const responseRekey = await rekeyDatabase(newPassword);
        if (!responseRekey.success) {
            toast({
                title: "Error",
                description: responseRekey.message || "Failed to update master password",
                variant: "destructive",
            });
            return;
        }

        toast({
            title: "Success",
            description: "Master password has been updated successfully.",
        });

        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
    };

    return (
        <div className="min-h-screen bg-background">
            <div className="vault-background"></div>
            <header className="border-b bg-card/50 backdrop-blur-lg sticky top-0 z-10">
                <div className="container mx-auto px-4 py-4 flex items-center justify-between">
                    <div className="flex items-center space-x-4">
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => navigate("/dashboard")}
                            className="text-muted-foreground hover:text-foreground"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </Button>
                        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
                    </div>
                    <div className="flex items-center space-x-3">
                        <AppLogo size="large" withAnimation={false}></AppLogo>
                        <Button
                            onClick={handleSave}
                            disabled={!isFormChanged}
                            className={`transition-opacity ${!isFormChanged ? "opacity-50 cursor-not-allowed" : ""}`}
                        >
                            <Save className="w-5 h-5 mr-2" />
                            Save Changes
                        </Button>
                    </div>
                </div>
            </header>

            <main className="container mx-auto px-4 py-8 animate-fadeIn">
                <div className="max-w-2xl mx-auto space-y-12">
                    <div className="glass-effect rounded-xl p-6 shadow-lg border border-orange-300/20 dark:border-orange-800/30 relative overflow-hidden">
                        <div className="absolute -right-6 -top-6 w-24 h-24 bg-orange-500/10 rounded-full blur-xl"></div>
                        <div className="absolute -left-6 -bottom-6 w-24 h-24 bg-orange-500/5 rounded-full blur-xl"></div>

                        <h2 className="text-xl font-semibold flex items-center mb-6 text-orange-500 dark:text-orange-400">
                            <Sun className="w-5 h-5 mr-2" />
                            Appearance
                        </h2>

                        <div className="relative space-y-6">
                            <div className="flex items-center justify-between p-4 rounded-lg border border-border bg-background/50 hover:bg-background/80 transition-all duration-300">
                                <div className="space-y-1">
                                    <h3 className="font-medium text-foreground">Dark Mode</h3>
                                    <p className="text-sm text-muted-foreground">
                                        Toggle between light and dark themes
                                    </p>
                                </div>
                                <div className="flex items-center space-x-4">

                                    <ThemeToggle />

                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="glass-effect rounded-xl p-6 shadow-lg border border-orange-300/20 dark:border-orange-800/30 relative overflow-hidden">
                        <div className="absolute -right-6 -bottom-6 w-32 h-32 bg-orange-500/5 rounded-full blur-xl"></div>

                        <h2 className="text-xl font-semibold flex items-center mb-6 text-orange-500 dark:text-orange-400">
                            <Key className="w-5 h-5 mr-2" />
                            Change Master Password
                        </h2>

                        <form onSubmit={handlePasswordChange} className="space-y-4">
                            <div className="space-y-2">
                                <label htmlFor="currentPassword" className="text-sm font-medium flex items-center">
                                    <Shield className="w-4 h-4 mr-2 text-orange-500/70" />
                                    Current Password
                                </label>
                                <Input
                                    id="currentPassword"
                                    type="password"
                                    value={currentPassword}
                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                    required
                                    className="input-highlight"
                                />
                            </div>

                            <div className="space-y-2">
                                <label htmlFor="newPassword" className="text-sm font-medium flex items-center">
                                    <Shield className="w-4 h-4 mr-2 text-orange-500/70" />
                                    New Password
                                </label>
                                <Input
                                    id="newPassword"
                                    type="password"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    required
                                    className="input-highlight"
                                />
                            </div>

                            <div className="space-y-2">
                                <label htmlFor="confirmPassword" className="text-sm font-medium flex items-center">
                                    <Shield className="w-4 h-4 mr-2 text-orange-500/70" />
                                    Confirm New Password
                                </label>
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                    className="input-highlight"
                                />
                            </div>

                            <Button type="submit" className="w-full bg-orange-500 hover:bg-orange-600 text-white transition-all">
                                Update Master Password
                            </Button>
                        </form>
                    </div>

                    <div className="glass-effect rounded-xl p-6 shadow-lg border border-orange-300/20 dark:border-orange-800/30 relative overflow-hidden">
                        <div className="absolute -left-6 -top-6 w-24 h-24 bg-orange-500/5 rounded-full blur-xl"></div>

                        <h2 className="text-xl font-semibold flex items-center mb-6 text-orange-500 dark:text-orange-400">
                            <Clock className="w-5 h-5 mr-2" />
                            Security Parameters
                        </h2>

                        <div className="space-y-6">
                            <div className="p-4 rounded-lg border border-border bg-background/50 hover:bg-background/80 transition-all duration-300">
                                <div className="space-y-2">
                                    <label htmlFor="passwordLength" className="text-sm font-medium flex items-center">
                                        <Key className="w-4 h-4 mr-2 text-orange-500/70" />
                                        Default Password Length
                                    </label>
                                    <div className="flex items-center space-x-2">
                                        <Input
                                            id="passwordLength"
                                            type="number"
                                            min="8"
                                            max="64"
                                            value={passwordLength}
                                            onChange={(e) => {
                                                setPasswordLength(e.target.value);
                                                handleFormChange();
                                            }}
                                            className="max-w-[120px] input-highlight"
                                        />
                                        <span className="text-sm text-muted-foreground">characters</span>
                                    </div>
                                    <p className="text-sm text-muted-foreground">
                                        Recommended: 12 characters or more for strong security
                                    </p>
                                </div>
                            </div>

                            <div className="p-4 rounded-lg border border-border bg-background/50 hover:bg-background/80 transition-all duration-300">
                                <div className="space-y-2">
                                    <label htmlFor="lockTimeout" className="text-sm font-medium flex items-center">
                                        <Clock className="w-4 h-4 mr-2 text-orange-500/70" />
                                        Auto-Lock Timeout
                                    </label>
                                    <div className="flex items-center space-x-2">
                                        <Input
                                            id="lockTimeout"
                                            type="number"
                                            min="1"
                                            max="60"
                                            value={lockTimeout}
                                            onChange={(e) => {
                                                setLockTimeout(e.target.value);
                                                handleFormChange();
                                            }}
                                            className="max-w-[120px] input-highlight"
                                        />
                                        <span className="text-sm text-muted-foreground">minutes</span>
                                    </div>
                                    <p className="text-sm text-muted-foreground">
                                        Time of inactivity before the vault automatically locks
                                    </p>
                                </div>
                            </div>

                            <div className="p-4 rounded-lg border border-border bg-background/50 hover:bg-background/80 transition-all duration-300">
                                <div className="space-y-2">
                                    <label htmlFor="clipboardTimeout" className="text-sm font-medium flex items-center">
                                        <Clock className="w-4 h-4 mr-2 text-orange-500/70" />
                                        Clipboard Clear Timeout
                                    </label>
                                    <div className="flex items-center space-x-2">
                                        <Input
                                            id="clipboardTimeout"
                                            type="number"
                                            min="5"
                                            max="300"
                                            value={clipboardTimeout}
                                            onChange={(e) => {
                                                setClipboardTimeout(e.target.value);
                                                handleFormChange();
                                            }}
                                            className="max-w-[120px] input-highlight"
                                        />
                                        <span className="text-sm text-muted-foreground">seconds</span>
                                    </div>
                                    <p className="text-sm text-muted-foreground">
                                        Time before clipboard content is automatically cleared
                                    </p>
                                </div>
                            </div>

                            <div className="max-w-2xl mx-auto space-y-12 mt-12">
                                <div className="glass-effect rounded-xl p-6 shadow-lg border border-orange-300/20 dark:border-orange-800/30 relative overflow-hidden">
                                    <div className="absolute -right-6 -top-6 w-24 h-24 bg-orange-500/10 rounded-full blur-xl"></div>

                                    <h2 className="text-xl font-semibold flex items-center mb-6 text-orange-500 dark:text-orange-400">
                                        <Database className="w-5 h-5 mr-2" />
                                        Data Management
                                    </h2>

                                    <ImportExport />
                                </div>

                                <div className="glass-effect rounded-xl p-6 shadow-lg border border-orange-300/20 dark:border-orange-800/30 relative overflow-hidden">
                                    <div className="absolute -left-6 -bottom-6 w-24 h-24 bg-orange-500/5 rounded-full blur-xl"></div>
                                    <h2 className="text-xl font-semibold flex items-center mb-6 text-orange-500 dark:text-orange-400">
                                        <FileText className="w-5 h-5 mr-2" />
                                        Audit Logs
                                    </h2>
                                    <div className="p-4 rounded-lg border border-border bg-background/50 hover:bg-background/80 transition-all duration-300 flex justify-between items-center">
                                        <div>
                                            <h3 className="font-medium text-foreground">View Security Events</h3>
                                            <p className="text-sm text-muted-foreground">Check who accessed your vault and when.</p>
                                        </div>
                                        <Button variant="outline" onClick={() => navigate("/audit-log")}>
                                            View Logs
                                        </Button>
                                    </div>
                                </div>

                                <div className="glass-effect rounded-xl p-6 shadow-lg border border-orange-300/20 dark:border-orange-800/30 relative overflow-hidden">
                                    <div className="absolute -right-6 -bottom-6 w-32 h-32 bg-orange-500/5 rounded-full blur-xl"></div>
                                    <h2 className="text-xl font-semibold flex items-center mb-6 text-orange-500 dark:text-orange-400">
                                        <Wand2 className="w-5 h-5 mr-2" />
                                        Tools
                                    </h2>
                                    <div className="space-y-6">
                                        <div className="p-4 rounded-lg border border-border bg-background/50 hover:bg-background/80 transition-all duration-300">
                                            <h3 className="font-medium text-foreground mb-4">Password Generator</h3>
                                            <PasswordGenerator />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
};

export default Settings;
