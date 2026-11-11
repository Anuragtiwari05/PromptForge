"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useLayoutEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  applyTheme,
  readStoredTheme,
  resolveTheme,
  saveTheme,
  systemTheme,
} from "@/lib/theme";

export function ThemeToggle() {
  // React Strict Mode remounts <html> in development and clears the attribute
  // the inline script set. Re-apply it before paint. No-op in production.
  useLayoutEffect(() => {
    applyTheme(resolveTheme());
  }, []);

  // Follow the system setting live until the visitor makes a choice.
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (readStoredTheme() === null) applyTheme(systemTheme());
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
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
      <Moon className="theme-icon-light" aria-hidden="true" />
      <Sun className="theme-icon-dark" aria-hidden="true" />
    </Button>
  );
}
