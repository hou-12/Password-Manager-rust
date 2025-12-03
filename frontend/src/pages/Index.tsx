
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { useToast } from "../hooks/use-toast.js";
import { LockKeyhole, Shield, Key } from "lucide-react";
import { unlock, minimizeVaultWindow, onExtensionFlag } from "../api.js";
import LoginHeader from "../components/LoginHeader.js";

const Index = () => {
  const [masterPassword, setMasterPassword] = useState("");
  const [openedFromExtension, setOpenedFromExtension] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    onExtensionFlag((flag: boolean) => {
      setOpenedFromExtension(flag);
      console.log("Opened from extension:", flag);
    }).catch((err: unknown) => {
        console.error("Error listening to extension flag:", err);
    });
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    
    try {
      const response = await unlock(masterPassword);
      if (response.success) {
        setMasterPassword("");
        toast({
          title: "Welcome back",
          description: "Your vault has been unlocked successfully.",
        });
        
        // Trigger minimization if opened from extension
        if (openedFromExtension) {
          minimizeVaultWindow()
            .then((minResp: unknown) => {
              console.log("Vault window minimized:", minResp);
            })
            .catch((err: unknown) => {
              console.error("Error minimizing vault window:", err);
            });
        }
        
        navigate("/dashboard");
      } else {
        setError(response.message || "Incorrect password. Please try again.");
        setMasterPassword("");
      }
    } catch (err) {
      setError("Connection error. Please try again.");
      console.error("Unlock error:", err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-decoration login-decoration-1"></div>
      <div className="login-decoration login-decoration-2"></div>
      <div className="login-decoration login-decoration-3"></div>
      <div className="vault-background"></div>
      
      <div className="login-form-container animate-fadeIn w-full max-w-md sm:max-w-lg">
        <LoginHeader />

        <div className="flex items-center justify-between space-x-2 sm:space-x-4 my-6 sm:my-8">
          <div className="feature-highlight">
            <div className="feature-icon-container">
              <Shield className="feature-icon" />
            </div>
            <span className="text-xs font-medium text-muted-foreground">Strong Encryption</span>
          </div>
          
          <div className="feature-highlight">
            <div className="feature-icon-container">
              <Key className="feature-icon" />
            </div>
            <span className="text-xs font-medium text-muted-foreground">Master Password</span>
          </div>
          
          <div className="feature-highlight">
            <div className="feature-icon-container">
              <LockKeyhole className="feature-icon" />
            </div>
            <span className="text-xs font-medium text-muted-foreground">Secure Storage</span>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="space-y-6">
          <div className="space-y-2">
            <label htmlFor="masterPassword" className="block text-sm font-medium text-foreground">
              Master Password
            </label>
            <Input
              id="masterPassword"
              type="password"
              placeholder="Enter your master password"
              className="premium-input w-full"
              value={masterPassword}
              onChange={(e) => setMasterPassword(e.target.value)}
              required
            />
          </div>

          <Button
            type="submit"
            className="w-full premium-button"
            disabled={isLoading}
          >
            {isLoading ? (
              <span className="flex items-center justify-center">
                <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Unlocking...
              </span>
            ) : (
              <span className="flex items-center justify-center">
                <LockKeyhole className="mr-2 h-4 w-4" />
                Unlock Vault
              </span>
            )}
          </Button>
        </form>
        
        {error && (
          <div className="error-container">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="error-icon">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            {error}
          </div>
        )}

        <div className="text-center mt-6">
          <p className="text-xs text-muted-foreground flex items-center justify-center">
            <Shield className="h-3 w-3 mr-1 text-orange-500" />
            Protected by industry-standard encryption
          </p>
        </div>
      </div>
    </div>
  );
};

export default Index;
