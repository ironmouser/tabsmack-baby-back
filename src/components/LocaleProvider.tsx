"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  LOCALE_COOKIE_NAME,
  getCopy,
  normalizeLocale,
  type AppLocale,
  type UiCopy,
} from "@/lib/i18n";

interface LocaleContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  t: UiCopy;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: "en",
  setLocale: () => {},
  t: getCopy("en"),
});

export function LocaleProvider({
  initialLocale,
  children,
}: {
  initialLocale: AppLocale;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<AppLocale>(initialLocale);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LOCALE_COOKIE_NAME);
      if (saved === "en" || saved === "es") {
        if (saved !== locale) {
          setLocaleState(saved);
          document.cookie = `${LOCALE_COOKIE_NAME}=${saved}; path=/; max-age=31536000; SameSite=Lax`;
        }
        document.documentElement.lang = saved;
        return;
      }
    } catch {
      // ignore storage errors
    }
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback(
    (nextRaw: AppLocale) => {
      const next = normalizeLocale(nextRaw);
      setLocaleState(next);
      if (typeof document !== "undefined") {
        document.documentElement.lang = next;
        document.cookie = `${LOCALE_COOKIE_NAME}=${next}; path=/; max-age=31536000; SameSite=Lax`;
      }
      try {
        window.localStorage.setItem(LOCALE_COOKIE_NAME, next);
      } catch {
        // ignore storage errors
      }
      router.refresh();
    },
    [router]
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t: getCopy(locale),
    }),
    [locale, setLocale]
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}

export function LocaleToggle({
  className = "",
  variant = "default",
}: {
  className?: string;
  variant?: "default" | "coral";
}) {
  const { locale, setLocale } = useLocale();

  return (
    <div
      role="group"
      aria-label="Language / Idioma"
      className={`inline-flex shrink-0 items-center rounded-full p-0.5 text-[11px] font-bold ${
        variant === "coral"
          ? "bg-white/95 ring-1 ring-black/[0.06] shadow-xs"
          : "surface-recessed"
      } ${className}`}
    >
      {(["en", "es"] as const).map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => setLocale(code)}
            aria-pressed={active}
            className={`min-h-[26px] min-w-[30px] rounded-full px-2 uppercase transition-colors active:scale-95 ${
              active
                ? "bg-[#18181B] text-white shadow-2xs"
                : "text-[#71717A] hover:text-[#18181B]"
            }`}
          >
            {code}
          </button>
        );
      })}
    </div>
  );
}
