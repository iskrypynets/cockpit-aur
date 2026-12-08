import { MAX_LOG_SIZE_BYTES } from "./constants";

export const MAX_SEARCH_LENGTH = 256;
const MAX_ERROR_LENGTH = 500;

/** Append streamed output to a log, keeping only the trailing cap bytes. */
export function appendCapped(prev: string, data: string, cap = MAX_LOG_SIZE_BYTES): string {
  const next = prev + data;
  return next.length > cap ? next.slice(next.length - cap) : next;
}

// The substring fallback covers errors that arrive as raw stream output
// without the structured envelope; the backend's code is authoritative.
export function isDbLockError(message: string, code?: string): boolean {
  if (code === "database_locked") return true;
  const lower = message.toLowerCase();
  return lower.includes("unable to lock database") || lower.includes("database is locked");
}

export function sanitizeSearchInput(input: string): string {
  return input.trim().normalize("NFC").slice(0, MAX_SEARCH_LENGTH);
}

export function sanitizeErrorMessage(message: string | null | undefined): string {
  if (!message) return "An unknown error occurred";
  const cleaned = message.replace(/[\x00-\x1F\x7F]/g, " ").trim();
  if (cleaned.length > MAX_ERROR_LENGTH) {
    return cleaned.slice(0, MAX_ERROR_LENGTH) + "...";
  }
  return cleaned || "An unknown error occurred";
}

const ALLOWED_URL_PROTOCOLS = ["http:", "https:"];

export function sanitizeUrl(url: string | null | undefined): string | null {
  if (!url) return null;

  try {
    const parsed = new URL(url);
    if (!ALLOWED_URL_PROTOCOLS.includes(parsed.protocol)) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/** "1 package", "3 packages"; `many` defaults to `one` + "s". */
import { getLocale, _ } from "./i18n";

const UK_PLURALS: Record<string, [string, string, string]> = {
  package: ["пакет", "пакети", "пакетів"],
  transaction: ["транзакція", "транзакції", "транзакцій"],
  "new transaction": ["нова транзакція", "нові транзакції", "нових транзакцій"],
  entry: ["запис", "записи", "записів"],
  orphan: ["сирота", "сироти", "сиріт"],
  mirror: ["дзеркало", "дзеркала", "дзеркал"],
  repository: ["репозиторій", "репозиторії", "репозиторіїв"],
  key: ["ключ", "ключі", "ключів"],
  file: ["файл", "файли", "файлів"],
  update: ["оновлення", "оновлення", "оновлень"],
  advisory: ["сповіщення", "сповіщення", "сповіщень"],
  service: ["служба", "служби", "служб"],
  backup: ["резервна копія", "резервні копії", "резервних копій"],
  run: ["запуск", "запуски", "запусків"],
  day: ["день", "дні", "днів"],
  hour: ["година", "години", "годин"],
  minute: ["хвилина", "хвилини", "хвилин"],
  second: ["секунда", "секунди", "секунд"],
  line: ["рядок", "рядки", "рядків"],
  item: ["елемент", "елементи", "елементів"],
  group: ["група", "групи", "груп"],
  dependency: ["залежність", "залежності", "залежностей"],
  conflict: ["конфлікт", "конфлікти", "конфліктів"],
  warning: ["попередження", "попередження", "попереджень"],
  error: ["помилка", "помилки", "помилок"],
  signoff: ["підпис", "підписи", "підписів"],
  version: ["версія", "версії", "версій"],
  "cached version": ["кешована версія", "кешовані версії", "кешованих версій"],
  "cached file": ["кешований файл", "кешовані файли", "кешованих файлів"],
};

function ukPluralForm(n: number, forms: [string, string, string]): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

export function plural(n: number, one: string, many = `${one}s`): string {
  if (getLocale() === "uk") {
    const forms = UK_PLURALS[one];
    const word = forms ? ukPluralForm(n, forms) : _(n === 1 ? one : many);
    return `${n.toLocaleString("uk-UA")} ${word}`;
  }
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/** Result line for an ignore or unignore. */
export function ignoreNotice(name: string, ignored: boolean): string {
  return ignored
    ? _("{name} is now ignored during upgrades", { name })
    : _("{name} is no longer ignored during upgrades", { name });
}

export const REPO_NAME_RE = /^[A-Za-z0-9._-]+$/;

export const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error);
