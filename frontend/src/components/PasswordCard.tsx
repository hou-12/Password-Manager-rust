
import {useRef, useState} from "react";
import { Copy, ExternalLink, Globe, MoreVertical, Trash2, Pencil } from "lucide-react";
import { Button } from "./ui/button.js";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./ui/dialog.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu.js";
import { useToast } from "../hooks/use-toast.js";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@radix-ui/react-select";
import { Input } from "./ui/input.js";
import { deletePassword, updatePassword, getPassword } from "../api.js";
import EditPasswordDialog from "./EditPasswordDialog.js";
import { Badge } from "./ui/badge.js";

interface PasswordCardProps {
  password: {
    id: number;
    url: string;
    category: string;
    username: string;
    password: string;
  };
  onDelete?: (id: number) => void;
  onUpdate?: (
      id: number,
      updatedPassword: Omit<PasswordCardProps["password"], "id">
  ) => void;
}

const PasswordCard = ({ password, onDelete, onUpdate }: PasswordCardProps) => {
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [error, setError] = useState("");
  const { toast } = useToast();
  const clipboardTimeout = Number(localStorage.getItem("clipboardTimeout") || "30") * 1000;

  const clipboardTimeoutRef = useRef<number | null>(null);

  const handleCopy = async (text: string, type: string) => {
    try {
      // Cancel any pending clipboard clear timeout
      if (clipboardTimeoutRef.current !== null) {
        clearTimeout(clipboardTimeoutRef.current);
        clipboardTimeoutRef.current = null;
      }
      if (type === "Password") {
        const response = await getPassword(password.id);
        if (response.success) {
          text = response.data;
        } else {
          toast({
            title: "Error",
            description: "Failed to get password",
          });
          return;
        }
      }

      // Copy the text to the clipboard
      await navigator.clipboard.writeText(text);
      toast({
        title: `${type} Copied`,
        description: `${type} has been copied to your clipboard.`,
      });

      // Set a new timeout to clear the clipboard after 10 seconds
      clipboardTimeoutRef.current = window.setTimeout(async () => {
        await navigator.clipboard.writeText("");
        toast({
          title: `${type} Cleared`,
          description: `The clipboard has been cleared for security reasons.`,
        });
        clipboardTimeoutRef.current = null;
      }, clipboardTimeout);
    } catch (err) {
      console.error("Clipboard error:", err);
    }
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    const response = await deletePassword(password.id);
    if (response.success) {
      if (onDelete) {
        onDelete(password.id);
      }
      toast({
        title: "Password Deleted",
        description: "Your password has been successfully deleted.",
      });
    } else {
      setError(response.message || "Unknown error");
    }
  };

  // Get favicon URL from the password's URL
  const getFaviconUrl = (url: string) => {
    try {
      const urlObj = new URL(url.startsWith("http") ? url : `https://${url}`);
      return `https://www.google.com/s2/favicons?domain=${urlObj.hostname}&sz=64`;
    } catch {
      return null;
    }
  };

  // Format URL for display
  const formatUrl = (url: string) => {
    try {
      const urlObj = new URL(url.startsWith("http") ? url : `https://${url}`);
      return urlObj.hostname;
    } catch {
      return url;
    }
  };

  // Get full URL for opening in a new tab
  const getFullUrl = (url: string) => {
    return url.startsWith("http") ? url : `https://${url}`;
  };

  // Get category color based on category name
  const getCategoryColor = (category: string) => {
    switch (category.toLowerCase()) {
      case "social":
        return "bg-blue-500/10 text-blue-500 dark:bg-blue-500/20";
      case "work":
        return "bg-green-500/10 text-green-500 dark:bg-green-500/20";
      case "entertainment":
        return "bg-purple-500/10 text-purple-500 dark:bg-purple-500/20";
      case "personal":
        return "bg-yellow-500/10 text-yellow-500 dark:bg-yellow-500/20";
      case "development":
        return "bg-red-500/10 text-red-500 dark:bg-red-500/20";
      case "finance":
        return "bg-indigo-500/10 text-indigo-500 dark:bg-indigo-500/20";
      default:
        return "bg-gray-500/10 text-gray-500 dark:bg-gray-500/20";
    }
  };

  return (
      <>
        <div className="bg-card border rounded-lg p-4 hover:shadow-lg transition-all duration-200 password-card">
          <div className="flex items-start justify-between">
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-md bg-primary/10">
                {getFaviconUrl(password.url) ? (
                    <img
                        src={getFaviconUrl(password.url)}
                        alt={formatUrl(password.url)}
                        className="w-5 h-5"
                        onError={(e) => {
                          e.currentTarget.src = '';
                          e.currentTarget.style.display = 'none';
                          e.currentTarget.parentElement.innerHTML = '<Globe class="w-5 h-5 text-primary" />';
                        }}
                    />
                ) : (
                  <Globe className="w-5 h-5 text-primary" />
                )}
              </div>
              <div>
                <h3 className="font-medium text-foreground">{formatUrl(password.url)}</h3>
                <div className="flex items-center mt-1">
                  <Badge className={`text-xs px-2 py-0.5 rounded-full ${getCategoryColor(password.category)}`}>
                    {password.category}
                  </Badge>
                </div>
              </div>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="text-muted-foreground">
                  <MoreVertical className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onClick={() => handleCopy(password.username, "Username")}>
                  <Copy className="w-4 h-4 mr-2" />
                  Copy Username
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleCopy("", "Password")}>
                  <Copy className="w-4 h-4 mr-2" />
                  Copy Password
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => window.open(getFullUrl(password.url), '_blank')}>
                  <ExternalLink className="w-4 h-4 mr-2" />
                  Open Website
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setIsEditDialogOpen(true)}>
                  <Pencil className="w-4 h-4 mr-2" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem className="text-destructive" onClick={handleDelete}>
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Username</span>
              <div className="flex items-center space-x-2">
                <span className="text-sm text-foreground">{password.username}</span>
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground"
                    onClick={() => handleCopy(password.username, "Username")}
                >
                  <Copy className="w-3 h-3" />
                </Button>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Password</span>
              <div className="flex items-center space-x-2">
              <span className="text-sm text-foreground">
                {"•".repeat(8)}
              </span>
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground"
                    onClick={() => handleCopy(password.password, "Password")}
                >
                  <Copy className="w-3 h-3" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        <EditPasswordDialog
          open={isEditDialogOpen}
          password={password}
          onOpenChange={setIsEditDialogOpen}
          onClose={() => setIsEditDialogOpen(false)}
          onSuccess={onUpdate ? () => onUpdate(password.id, password) : undefined}
        />
      </>
  );
};

export default PasswordCard;
