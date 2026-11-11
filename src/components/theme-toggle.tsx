"use client";

import { Moon, Sun } from "lucide-react";
import { useLayoutEffect } from "react";
import { Button } from "@/components/ui/button";
import { applyTheme, resolveTheme, saveTheme } from "@/lib/theme";

export function ThemeToggle() {
  // React Strict Mode remounts <html> in development and clears the attribute
  // the inline script set. Re-apply it before paint. No-op in production.
  useLayoutEffect(() => {
    applyTheme(resolveTheme());
  }, []);

  function toggle() {
    const next = resolveTheme() === "dark" ? "light" : "dark";
    saveTheme(next);
    applyTheme(next);
  }

  // Both icons are rendered and CSS shows the right one. The server cannot
  // know the theme, and this avoids a hydration mismatch.
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={toggle}
      aria-label="Switch between light and dark theme"
      title="Switch between light and dark theme"
    >
      <Sun className="theme-icon-dark" aria-hidden="true" />
      <Moon className="theme-icon-light" aria-hidden="true" />
    </Button>
  );
}
