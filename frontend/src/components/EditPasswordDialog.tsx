import { useState } from "react";
import { cn } from "../lib/utils.js";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "./ui/dialog.js";
import { Button } from "./ui/button.js";
import { Input } from "./ui/input.js";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "./ui/select.js";
import { useToast } from "../hooks/use-toast.js";
import { calculatePasswordStrength, generatePassword } from "../lib/passwordUtils.js";
import { updatePassword } from "../api.js";
import { PasswordEntry } from "../types.js";
import {Dices, Eye, EyeOff} from "lucide-react";
import {Progress} from "@radix-ui/react-progress";


interface EditPasswordDialogProps {
    open: boolean;
    password: PasswordEntry;
    onOpenChange: (open: boolean) => void;
    onClose: () => void;
    onSuccess?: () => void; // Callback after successful update
}

const categories = [
    "Social",
    "Work",
    "Entertainment",
    "Personal",
    "Development",
    "Finance",
    "Other",
];

const EditPasswordDialog = ({
                                open,
                                password,
                                onOpenChange,
                                onClose,
                                onSuccess,
                            }: EditPasswordDialogProps) => {
    const [formData, setFormData] = useState<Partial<PasswordEntry>>(password);
    const [showPassword, setShowPassword] = useState(false);
    const [ , setError] = useState<string | null>(null);
    const { toast } = useToast();
    const defaultLength = Number(localStorage.getItem("passwordLength") || "12");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null); // Reset previous errors

        try {
            // Update the password
            const updatedPassword = await updatePassword(password.id, formData.url, formData.category, formData.username, formData.password);
            if (updatedPassword.success) {
                toast({
                    title: "Success",
                    description: "Password updated successfully",
                });
                onOpenChange(false);
                onClose(); // Close the dialog
                if (onSuccess) {
                    onSuccess(); // Refresh the password list
                }
            } else {
                setError("Failed to update password");
            }
        } catch (error) {
            setError("Error updating password");
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="bg-background">
                <DialogHeader>
                    <DialogTitle>Edit Password</DialogTitle>
                    <DialogDescription>Edit the details for {password.url}</DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-6">
                    {/* URL field */}
                    <div className="space-y-2">
                        <label className="text-sm text-muted-foreground">URL</label>
                        <Input
                            type="url"
                            placeholder="https://example.com"
                            value={formData.url ?? ""}
                            onChange={(e) => {
                                setFormData({ ...formData, url: e.target.value });
                            }}
                            required
                        />
                    </div>

                    {/* Category field */}
                    <div className="space-y-2">
                        <label className="text-sm text-muted-foreground">Category</label>
                        <Select
                            value={formData.category}
                            onValueChange={(value) => {
                                setFormData({ ...formData, category: value });
                            }}
                        >
                            <SelectTrigger>
                                <SelectValue placeholder="Select category" />
                            </SelectTrigger>
                            <SelectContent>
                                {categories.map((category) => (
                                    <SelectItem
                                        key={category}
                                        value={category.toLowerCase()}
                                    >
                                        {category}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Username field */}
                    <div className="space-y-2">
                        <label className="text-sm text-muted-foreground">Username</label>
                        <Input
                            type="text"
                            placeholder="johndoe"
                            value={formData.username ?? ""}
                            onChange={(e) => {
                                setFormData({ ...formData, username: e.target.value });
                            }}
                            required
                        />
                    </div>

                    {/* Password field with strength indicator */}
                    <div className="space-y-2">
                        <label className="text-sm text-muted-foreground">Password</label>
                        <div className="relative">
                            <Input
                                type={showPassword ? "text" : "password"}
                                placeholder="Enter password"
                                className="pr-24"
                                value={formData.password ?? ""}
                                onChange={(e) => {
                                    setFormData({ ...formData, password: e.target.value });
                                }}

                            />
                            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    onClick={() => setShowPassword(!showPassword)}
                                >
                                    {showPassword ? (
                                        <EyeOff className="h-4 w-4" />
                                    ) : (
                                        <Eye className="h-4 w-4" />
                                    )}
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    onClick={() => {
                                        const newPassword = generatePassword(defaultLength);
                                        setFormData({ ...formData, password: newPassword });
                                    }}
                                >
                                    <Dices className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                        <PasswordStrengthIndicator password={formData.password} />
                    </div>

                    <div className="flex justify-end space-x-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={onClose}
                        >
                            Cancel
                        </Button>
                        <Button type="submit">Save Changes</Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
};

export default EditPasswordDialog;

// Helper component to display password strength
const PasswordStrengthIndicator = ({ password }: { password: string }) => {
    if (password){
    const strength = calculatePasswordStrength(password);
    return (
        <div className="space-y-1 mt-2">
            <Progress value={strength} />
            <p
                className={cn("text-xs", {
                    "text-destructive": strength < 40,
                    "text-muted-foreground": strength < 60,
                    "text-foreground": strength < 80,
                    "text-primary": strength >= 80,
                })}
            >
                Password Strength:{" "}
                {strength < 40 ? "Weak" : strength < 60 ? "Fair" : strength < 80 ? "Good" : "Strong"}
            </p>
        </div>
    );}
};