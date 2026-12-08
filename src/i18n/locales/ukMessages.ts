import { ukCore } from "./ukCore";
import { ukHistory } from "./ukHistory";
import { ukModals } from "./ukModals";
import { ukSystem } from "./ukSystem";

/**
 * Ukrainian (uk_UA.UTF-8) UI translations keyed by English default text.
 * Used by `_()` in `src/i18n/index.ts`.
 */
export const ukMessages: Record<string, string> = {
  ...ukCore,
  ...ukHistory,
  ...ukSystem,
  ...ukModals,

  // Root & Shell
  "cockpit-pacman stopped working": "cockpit-pacman припинив роботу",
  "Reload the page to start it again.": "Перезавантажте сторінку, щоб запустити його знову.",
  "Reload page": "Перезавантажити сторінку",
  "Unknown": "Невідомо",

  // Settings Modal
  "AUR and System Settings": "Налаштування AUR та системи",
  "AUR & Timeout Settings": "Налаштування AUR і тайм-аутів",
  "Interface Language": "Мова інтерфейсу",
  "Auto (Cockpit shell)": "Авто (мова оболонки Cockpit)",
  "English": "English",
  "Українська": "Українська",
  "Follows the Cockpit shell language by default, falling back to English.": "За замовчуванням використовує мову оболонки Cockpit, інакше — англійську.",
  "AUR Server Cache TTL (Time to Live)": "Час життя кешу сервера AUR (TTL)",
  "Clear AUR Cache": "Очистити кеш AUR",
  "AUR cache cleared successfully": "Кеш AUR успішно очищено",
  "Keeps cached metadata for AUR packages to reduce RPC queries to aur.archlinux.org and avoid anti-bot/rate limits.": "Зберігає кешовані метадані пакетів AUR, щоб зменшити кількість RPC-запитів до aur.archlinux.org і уникнути обмежень частоти.",
  "AUR Build & Upgrade Timeout": "Тайм-аут збірки та оновлення AUR",
  "Maximum duration allowed for building and installing AUR packages (useful for large packages like browsers or IDEs).": "Максимальна тривалість збірки та встановлення пакетів AUR (корисно для великих пакетів, як-от браузери чи IDE).",
  "AUR RPC Network Request Timeout": "Тайм-аут мережевого запиту AUR RPC",
  "Timeout for connecting and querying the AUR RPC server.": "Тайм-аут підключення та запиту до сервера AUR RPC.",
  "Check security advisories from Arch Security Tracker": "Перевіряти сповіщення безпеки з Arch Security Tracker",
  "Save Settings": "Зберегти налаштування",
  "Cancel": "Скасувати",
  "10 minutes": "10 хвилин",
  "30 minutes (Default)": "30 хвилин (за замовчуванням)",
  "1 hour": "1 година",
  "2 hours": "2 години",
  "4 hours": "4 години",
  "24 hours": "24 години",
  "30 minutes": "30 хвилин",
  "1 hour (Default)": "1 година (за замовчуванням)",
  "3 hours": "3 години",
  "6 hours": "6 годин",
  "15 seconds": "15 секунд",
  "30 seconds (Default)": "30 секунд (за замовчуванням)",
  "60 seconds": "60 секунд",
  "120 seconds": "120 секунд",

  // Common notices
  "{name} is now ignored during upgrades": "{name} тепер ігнорується під час оновлень",
  "{name} is no longer ignored during upgrades": "{name} більше не ігнорується під час оновлень",
};
