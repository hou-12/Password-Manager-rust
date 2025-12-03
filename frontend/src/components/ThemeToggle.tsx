
import { Moon, Sun } from "lucide-react";
import { Button } from "./ui/button.js";
import { useTheme } from "../lib/components/useTheme.js";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      className="text-muted-foreground hover:text-foreground"
    >
      {theme === "dark" ? (
        <Sun className="w-5 h-5 text-orange-500/70" />
      ) : (
        <Moon className="w-5 h-5 text-orange-500/70" />
      )}
      <span className="sr-only">Toggle theme</span>
    </Button>
  );
}
