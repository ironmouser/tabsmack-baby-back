"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  getStoredThemeMode,
  resolveTheme,
  saveThemeMode,
  THEME_MODE_STORAGE_KEY,
  type ResolvedTheme,
  type ThemeMode,
} from "@/lib/theme";

export type AppTheme = ResolvedTheme;
export { resolveTheme, THEME_MODE_STORAGE_KEY, type ThemeMode };

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (next: ThemeMode) => void;
  theme: AppTheme;
  setTheme: (next: AppTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "dark",
  setMode: () => {},
  theme: "dark",
  setTheme: () => {},
});

function applyResolvedTheme(next: AppTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", next === "dark");
  const color = next === "dark" ? "#0A0A0A" : "#F8F7F5";
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  if (metas.length > 0) {
    metas.forEach((meta) => meta.setAttribute("content", color));
  } else {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = color;
    document.head.appendChild(meta);
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("dark");
  const [theme, setThemeState] = useState<AppTheme>("dark");

  const syncFromMode = useCallback((targetMode: ThemeMode) => {
    const resolved = resolveTheme(targetMode);
    setThemeState(resolved);
    applyResolvedTheme(resolved);
  }, []);

  useEffect(() => {
    const initialMode = getStoredThemeMode();
    setModeState(initialMode);
    syncFromMode(initialMode);
  }, [syncFromMode]);

  useEffect(() => {
    if (mode !== "auto") return;

    const checkAutoTheme = () => {
      syncFromMode("auto");
    };

    const intervalId = window.setInterval(checkAutoTheme, 60_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkAutoTheme();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [mode, syncFromMode]);

  const setMode = useCallback(
    (next: ThemeMode) => {
      setModeState(next);
      syncFromMode(next);
      saveThemeMode(next);
    },
    [syncFromMode]
  );

  const setTheme = useCallback(
    (next: AppTheme) => {
      setMode(next);
    },
    [setMode]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      setMode,
      theme,
      setTheme,
    }),
    [mode, setMode, theme, setTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
