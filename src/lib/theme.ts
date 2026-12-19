export type ThemeMode = "light" | "dark" | "auto";
export type ResolvedTheme = "light" | "dark";

export const THEME_MODE_STORAGE_KEY = "tabsmack_theme_mode";

export function parseThemeMode(value: unknown): ThemeMode {
  if (value === "light" || value === "dark" || value === "auto") {
    return value;
  }
  return "dark";
}

export function resolveTheme(
  mode: ThemeMode,
  now: Date = new Date()
): ResolvedTheme {
  if (mode === "light" || mode === "dark") return mode;
  const hour = now.getHours();
  return hour >= 6 && hour < 18 ? "light" : "dark";
}

export function getStoredThemeMode(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  try {
    return parseThemeMode(window.localStorage.getItem(THEME_MODE_STORAGE_KEY));
  } catch {
    return "dark";
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors in private browsing
  }
}
