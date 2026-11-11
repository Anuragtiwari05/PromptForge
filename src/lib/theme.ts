export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "pf-theme";

/** Dark is the default for every visitor until they choose otherwise. */
export const DEFAULT_THEME: Theme = "dark";

/**
 * Inline script that runs while the HTML is parsed, before the first paint.
 * It sets data-theme on <html> from the saved choice, or the default theme.
 * This is what prevents a flash of the wrong theme. Keep it dependency free
 * and wrapped in try/catch because storage can be blocked.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=null;try{t=localStorage.getItem("${THEME_STORAGE_KEY}")}catch(e){}if(t!=="light"&&t!=="dark"){t="${DEFAULT_THEME}"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export function readStoredTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

/** The theme in effect right now: the saved choice, else the default. */
export function resolveTheme(): Theme {
  return readStoredTheme() ?? DEFAULT_THEME;
}

export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage is blocked. The choice still applies for this visit.
  }
}
