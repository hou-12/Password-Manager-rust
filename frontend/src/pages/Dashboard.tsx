
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Lock,
  Plus,
  Search,
  Shield,
  Coffee,
  Briefcase,
  Home,
  Globe, Settings,
} from "lucide-react";
import { Button } from "../components/ui/button.js";
import { Input } from "../components/ui/input.js";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs.js";
import { useToast } from "../hooks/use-toast.js";
import PasswordCard from "../components/PasswordCard.js";
import AddPasswordDialog from "../components/AddPasswordDialog.js";
import { lock, readPasswords } from "../api.js";
import { useIdleTimer } from "../hooks/useIdleTimer.js";
import { ThemeToggle } from "../components/ThemeToggle.js";
import AppLogo from "../components/AppLogo.js";
import GeneratorDialog from "../components/GeneratorDialog.js";
import { Onboarding } from "../components/Onboarding.js";
import { Wand2 } from "lucide-react";

const categories = [
  { id: "all", label: "All", icon: Shield },
  { id: "social", label: "Social", icon: Globe },
  { id: "work", label: "Work", icon: Briefcase },
  { id: "entertainment", label: "Entertainment", icon: Coffee },
  { id: "personal", label: "Personal", icon: Home },
];

const Dashboard = () => {
  const [lockTimeout, setLockTimeout] = useState("5");
  const [search, setSearch] = useState("");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const navigate = useNavigate();
  const [passwords, setPasswords] = useState<PasswordEntry[]>([]);
  const { toast } = useToast();
  const [activeCategory, setActiveCategory] = useState("all");
  const [isLoading, setIsLoading] = useState(true);
  const idleTimeout = Number(localStorage.getItem("lockTimeout") || "5") * 60 * 1000;

  useEffect(() => {
    const hasSeenOnboarding = localStorage.getItem("hasSeenOnboarding");
    if (!hasSeenOnboarding) {
      setShowOnboarding(true);
    }
  }, []);

  const handleOnboardingComplete = () => {
    localStorage.setItem("hasSeenOnboarding", "true");
    setShowOnboarding(false);
  };

  const fetchPasswords = async () => {
    setIsLoading(true);
    try {
      const response = await readPasswords();
      if (response.success && response.data) {
        setPasswords(response.data);
      } else {
        console.error('Error fetching passwords:', response.message);
        toast({
          title: "Error",
          description: "Failed to load passwords",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Error fetching passwords:', error);
      toast({
        title: "Error",
        description: "Failed to load passwords",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleLock = async () => {
    await lock();
    navigate("/");
    toast({
      title: "Vault Locked",
      description: "Your vault has been securely locked.",
    });
  };

  // Use idle timer to auto-lock after 5 minutes of inactivity.
  useIdleTimer(() => {
    // Auto-lock callback
    handleLock();
  }, idleTimeout);

  // Filter passwords based on search query and active category
  const filteredPasswords = passwords.filter(password => {
    const matchesSearch = search.trim() === '' ||
      password.url.toLowerCase().includes(search.toLowerCase()) ||
      password.username.toLowerCase().includes(search.toLowerCase()) ||
      password.category.toLowerCase().includes(search.toLowerCase());

    const matchesCategory = activeCategory === 'all' ||
      password.category.toLowerCase() === activeCategory.toLowerCase();

    return matchesSearch && matchesCategory;
  });

  useEffect(() => {
    fetchPasswords();

    // Listen for password-saved event from main process (e.g. from extension)
    const handlePasswordSaved = () => {
      fetchPasswords();
      toast({
        title: "Password Saved",
        description: "A new password was saved from the extension.",
      });
    };

    if (window.electronAPI) {
      window.electronAPI.onPasswordSaved(handlePasswordSaved);
    }

    return () => {
      if (window.electronAPI) {
        // Cleanup listener if possible, or just let it be if it's a one-off
        // Ideally we should have an off method exposed
        // window.electronAPI.off('password-saved', handlePasswordSaved);
      }
    };
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card/50 backdrop-blur-lg sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="p-2">
              <AppLogo size={"medium"} withAnimation={false} />
            </div>
            <h1 className="text-2xl font-bold text-foreground">
              Secure Vault
            </h1>
          </div>
          <div className="flex items-center space-x-2">
            <ThemeToggle />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/settings")}
              className="text-muted-foreground hover:text-foreground"
            >
              <Settings className="w-5 h-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleLock}
              className="text-muted-foreground hover:text-foreground"
            >
              <Lock className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 animate-fadeIn">
        <div className="mb-8 space-y-4">
          <div className="flex items-center justify-between flex-col md:flex-row gap-4">
            <div className="relative flex-1 w-full max-w-md">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Search passwords..."
                className="pl-10"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex gap-2 w-full md:w-auto">
              <Button
                variant="outline"
                onClick={() => setIsGeneratorOpen(true)}
                className="flex-1 md:flex-none"
              >
                <Wand2 className="w-5 h-5 mr-2" />
                Generator
              </Button>
              <Button
                onClick={() => setIsAddDialogOpen(true)}
                className="flex-1 md:flex-none"
              >
                <Plus className="w-5 h-5 mr-2" />
                Add Password
              </Button>
            </div>
          </div>
        </div>

        <Tabs
          defaultValue="all"
          className="space-y-8"
          value={activeCategory}
          onValueChange={setActiveCategory}
        >
          <TabsList className="bg-muted overflow-auto flex flex-nowrap sm:flex-wrap w-full">
            {categories.map((category) => (
              <TabsTrigger
                key={category.id}
                value={category.id}
                className="data-[state=active]:bg-background flex-shrink-0"
              >
                <category.icon className="w-4 h-4 mr-2" />
                {category.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value={activeCategory} className="min-h-[300px]">
            {isLoading ? (
              <div className="flex justify-center items-center h-[300px]">
                <div className="animate-pulse flex flex-col items-center">
                  <div className="h-16 w-16 bg-muted rounded-full mb-4"></div>
                  <div className="h-4 w-32 bg-muted rounded"></div>
                </div>
              </div>
            ) : filteredPasswords.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredPasswords.map((password) => (
                  <PasswordCard
                    key={password.id}
                    password={password}
                    onUpdate={fetchPasswords}
                    onDelete={fetchPasswords}
                  />
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-[300px] text-center">
                <div className="bg-muted/30 p-6 rounded-full mb-4">
                  <Lock className="w-12 h-12 text-muted-foreground" />
                </div>
                <h3 className="text-xl font-medium mb-2">No passwords found</h3>
                <p className="text-muted-foreground max-w-md">
                  {search ? "Try modifying your search query" : "Add your first password to get started"}
                </p>
                <Button
                  className="mt-6"
                  onClick={() => setIsAddDialogOpen(true)}
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Add Password
                </Button>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </main>

      <AddPasswordDialog
        open={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        onSuccess={fetchPasswords}
      />
      <GeneratorDialog
        open={isGeneratorOpen}
        onOpenChange={setIsGeneratorOpen}
      />
      {showOnboarding && <Onboarding onComplete={handleOnboardingComplete} />}
    </div>
  );
};

export default Dashboard;

