import { useState } from "react";
import { cn } from "../lib/utils.js";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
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
import { Dices, Eye, EyeOff } from "lucide-react";
import { Progress } from "./ui/progress.js";
import { createPassword } from "../api.js";
import {calculatePasswordStrength, generatePassword} from "../lib/passwordUtils.js";
import zxcvbn from "zxcvbn";

interface AddPasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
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


const AddPasswordDialog = ({ open, onOpenChange, onSuccess }: AddPasswordDialogProps) => {
  const [formData, setFormData] = useState({
    url: "",
    category: "",
    username: "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [passwordStrength, setPasswordStrength] = useState(0);
  const [error, setError] = useState('');
  const { toast } = useToast();
  const defaultLength = Number(localStorage.getItem("passwordLength") || "12");





  const handleGeneratePassword = () => {
    const newPassword = generatePassword(defaultLength);
    setFormData({ ...formData, password: newPassword });

    setPasswordStrength(calculatePasswordStrength(newPassword));
    toast({
      title: "Password Generated",
      description: "A secure password has been generated.",
    });
  };

  const handlePasswordChange = (e) => {
    const newPassword = e.target.value;
    setFormData({ ...formData, password: newPassword });
    // Evaluate the password strength using zxcvbn
    const result = zxcvbn(newPassword);
    // Convert zxcvbn score (0-4) to percentage (0-100)
    setPasswordStrength((result.score / 4) * 100);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const response = await createPassword(formData.url, formData.category, formData.username, formData.password);
    if (response.success) {

      toast({
        title: "Password Added",
        description: "Your password has been securely stored." + defaultLength,
      });
      if (onSuccess) {
        onSuccess(); // Refresh the password list
      }
      onOpenChange(false);
    } else {
      setError(response.message || "Unknown error");
    }


  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-background">
        <DialogHeader>
          <DialogTitle>Add New Password</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">URL</label>
              <Input
                type="url"
                placeholder="https://example.com"
                value={formData.url}
                onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Category</label>
              <Select
                value={formData.category}
                onValueChange={(value) => setFormData({ ...formData, category: value })}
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

            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Username</label>
              <Input
                type="text"
                placeholder="johndoe"
                value={formData.username}
                onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Password</label>
              <div className="relative">
                <Input
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter password"
                    className="pr-24"
                    value={formData.password}
                    onChange={handlePasswordChange}
                    required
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
                      onClick={handleGeneratePassword}
                  >
                    <Dices className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="space-y-1 mt-2">
                <Progress value={passwordStrength} />
                <p
                    className={cn(
                        "text-xs",
                        passwordStrength < 40
                            ? "text-destructive"
                            : passwordStrength < 60
                                ? "text-muted-foreground"
                                : passwordStrength < 80
                                    ? "text-foreground"
                                    : "text-primary"
                    )}
                >
                  Password Strength:{" "}
                  {passwordStrength < 40
                      ? "Weak"
                      : passwordStrength < 60
                          ? "Fair"
                          : passwordStrength < 80
                              ? "Good"
                              : "Strong"}
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end space-x-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
            >
              Add Password
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AddPasswordDialog;
