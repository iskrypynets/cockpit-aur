import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  detectCockpitLocale,
  detectLocale,
  getLocale,
  getLocalePreference,
  parseLocaleTag,
  refreshLocale,
  setLocalePreference,
  _,
} from "./index";

describe("i18n locale detection", () => {
  const originalCockpit = (window as unknown as { cockpit?: unknown }).cockpit;

  beforeEach(() => {
    localStorage.clear();
    document.cookie = "CockpitLang=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    delete (window as unknown as { cockpit?: unknown }).cockpit;
    refreshLocale();
  });

  afterEach(() => {
    localStorage.clear();
    document.cookie = "CockpitLang=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    if (originalCockpit !== undefined) {
      (window as unknown as { cockpit?: unknown }).cockpit = originalCockpit;
    } else {
      delete (window as unknown as { cockpit?: unknown }).cockpit;
    }
    setLocalePreference("auto");
  });

  it("parses standard locale tags including UTF-8 suffix", () => {
    expect(parseLocaleTag("uk")).toBe("uk");
    expect(parseLocaleTag("uk-UA")).toBe("uk");
    expect(parseLocaleTag("uk_UA.UTF-8")).toBe("uk");
    expect(parseLocaleTag("UK_ua.utf8")).toBe("uk");
    expect(parseLocaleTag("en")).toBe("en");
    expect(parseLocaleTag("en_US.UTF-8")).toBe("en");
    expect(parseLocaleTag("de_DE.UTF-8")).toBeNull();
    expect(parseLocaleTag("")).toBeNull();
  });

  it("defaults to English when Cockpit language is unset or non-Ukrainian", () => {
    expect(detectCockpitLocale()).toBe("en");
    expect(detectLocale()).toBe("en");

    (window as unknown as { cockpit?: { language?: string } }).cockpit = { language: "de-DE" };
    expect(detectCockpitLocale()).toBe("en");
  });

  it("uses Ukrainian when cockpit.language is Ukrainian", () => {
    (window as unknown as { cockpit?: { language?: string } }).cockpit = { language: "uk_UA.UTF-8" };
    expect(detectCockpitLocale()).toBe("uk");
    expect(refreshLocale()).toBe("uk");
    expect(_("Reload page")).toBe("Перезавантажити сторінку");
  });

  it("prefers CockpitLang cookie even when cockpit.language is default en", () => {
    (window as unknown as { cockpit?: { language?: string } }).cockpit = { language: "en" };
    document.cookie = "CockpitLang=uk-ua; path=/";
    expect(detectCockpitLocale()).toBe("uk");

    document.cookie = "CockpitLang=en-us; path=/";
    expect(detectCockpitLocale()).toBe("en");
  });

  it("falls back to navigator.language when CockpitLang cookie is absent and cockpit.language is default en", () => {
    (window as unknown as { cockpit?: { language?: string } }).cockpit = { language: "en" };
    const spy = vi.spyOn(navigator, "language", "get").mockReturnValue("uk-UA");
    try {
      expect(detectCockpitLocale()).toBe("uk");
    } finally {
      spy.mockRestore();
    }
  });

  it("allows manual override via setLocalePreference and resets on auto", () => {
    (window as unknown as { cockpit?: { language?: string } }).cockpit = { language: "uk-UA" };
    setLocalePreference("en");
    expect(getLocalePreference()).toBe("en");
    expect(getLocale()).toBe("en");
    expect(_("Reload page")).toBe("Reload page");

    setLocalePreference("auto");
    expect(getLocalePreference()).toBe("auto");
    expect(getLocale()).toBe("uk");
    expect(_("Reload page")).toBe("Перезавантажити сторінку");
  });
});
