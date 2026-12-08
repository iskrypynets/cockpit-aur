import { useEffect, useState } from "react";
import { en, type TranslationKey, type TranslationMap } from "./locales/en";
import { uk } from "./locales/uk";
import { ukMessages } from "./locales/ukMessages";

export type Locale = "en" | "uk";
export type LocalePreference = "auto" | Locale;

const LOCALES: Record<Locale, TranslationMap> = { en, uk };
const STORAGE_KEY = "cockpit-yay-locale";

type Listener = (locale: Locale) => void;
const listeners = new Set<Listener>();

export function parseLocaleTag(tag?: string | null): Locale | null {
  if (!tag) return null;
  const normalized = tag.trim().toLowerCase().split(".")[0].replace(/_/g, "-");
  if (normalized === "uk" || normalized.startsWith("uk-")) return "uk";
  if (normalized === "en" || normalized.startsWith("en-")) return "en";
  return null;
}

function readCockpitLangCookie(): string | null {
  if (typeof document === "undefined" || !document.cookie) return null;
  for (const part of document.cookie.split(";")) {
    const [rawKey, ...rawVal] = part.split("=");
    if (rawKey?.trim() === "CockpitLang") {
      try {
        return decodeURIComponent(rawVal.join("=").trim());
      } catch {
        return rawVal.join("=").trim();
      }
    }
  }
  return null;
}

export function detectCockpitLocale(): Locale {
  // 1. Cockpit shell's explicit Display Language cookie (same priority as Cockpit shell.js).
  const cookieLang = readCockpitLangCookie();
  if (cookieLang) {
    return parseLocaleTag(cookieLang) === "uk" ? "uk" : "en";
  }

  // 2. Non-default cockpit.language (base1/cockpit.js initializes it to "en" unless po.js overrides it).
  let cockpitLang: string | null | undefined;
  try {
    if (typeof cockpit !== "undefined" && cockpit?.language) {
      cockpitLang = cockpit.language;
    }
  } catch {
    // cockpit global may not be defined in unit tests
  }
  if (!cockpitLang && typeof window !== "undefined") {
    const win = window as unknown as { cockpit?: { language?: string } };
    cockpitLang = win.cockpit?.language;
  }
  if (parseLocaleTag(cockpitLang) === "uk") {
    return "uk";
  }

  // 3. Fallback to browser language when CockpitLang cookie is unset (exact Cockpit shell.js behavior).
  if (typeof navigator !== "undefined" && navigator.language) {
    return parseLocaleTag(navigator.language) === "uk" ? "uk" : "en";
  }

  return "en";
}

export function getLocalePreference(): LocalePreference {
  try {
    const stored = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (stored === "uk" || stored === "en") return stored;
  } catch {
    // Ignore storage errors
  }
  return "auto";
}

export function detectLocale(): Locale {
  const pref = getLocalePreference();
  if (pref !== "auto") return pref;
  return detectCockpitLocale();
}

let currentLocale: Locale = detectLocale();

export function getLocale(): Locale {
  return currentLocale;
}

export function refreshLocale(): Locale {
  const next = detectLocale();
  if (next !== currentLocale) {
    currentLocale = next;
    listeners.forEach((listener) => listener(next));
  }
  return currentLocale;
}

export function setLocalePreference(pref: LocalePreference): void {
  try {
    if (typeof window !== "undefined") {
      if (pref === "auto") {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, pref);
      }
    }
  } catch {
    // Ignore storage access errors
  }
  const next = pref === "auto" ? detectCockpitLocale() : pref;
  currentLocale = next;
  listeners.forEach((listener) => listener(next));
}

export function setLocale(locale: Locale): void {
  setLocalePreference(locale);
}

export function _(text: string, params?: Record<string, string | number>): string {
  let result = currentLocale === "uk" ? (ukMessages[text] ?? text) : text;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      result = result.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    }
  }
  return result;
}

export function t(key: TranslationKey, params?: Record<string, string | number>): string {
  const dictionary = LOCALES[currentLocale] || en;
  let text = dictionary[key] ?? en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    }
  }
  return text;
}

export function useTranslation() {
  const [locale, setCurrent] = useState<Locale>(currentLocale);

  useEffect(() => {
    const handleLocaleChange = (newLocale: Locale) => setCurrent(newLocale);
    listeners.add(handleLocaleChange);
    return () => {
      listeners.delete(handleLocaleChange);
    };
  }, []);

  return {
    locale,
    preference: getLocalePreference(),
    setLocale,
    setLocalePreference,
    t,
    _,
  };
}
