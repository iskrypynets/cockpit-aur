# Project Memory — cockpit-aur

## What it is
Cockpit plugin for Arch Linux package management (official repos + AUR via yay/paru).
- Frontend: TypeScript/React 19 + PatternFly, bundled with esbuild (src/ → dist/index.js).
- Backend: Rust (backend/src), spawned by frontend via cockpit.spawn(). Wire types via ts-rs → src/bindings.
- Tests: vitest (frontend), Rust #[cfg(test)] (backend), Playwright (e2e/).

## Layout
- src/*.ts(x) — frontend logic; src/components, src/hooks, src/contexts, src/i18n.
- backend/src/main.rs — CLI dispatch (argv → handlers). backend/src/handlers/* — feature handlers.
- backend/src/aur/runner.rs — spawns yay/paru. backend/src/validation.rs — input validators.
- backend/crates/* — arch-http-client, arch-mirror-client, arch-security-client, archweb-client.

## Key facts verified
- AUR helper is invoked via `sh -c` wrapper where the script only does redirection;
  actual helper args are passed as argv (after `--`), NOT interpolated into the script string.
  => package names are NOT shell-injected through that path. Still validate them.
- `aur-install`, `aur-upgrade`, and `aur-resolve-graph` validate package names via `validate_package_name`.
- AUR runtime files are isolated per user under XDG runtime dir / `/tmp/cockpit-aur-<uid>` (`backend/src/paths.rs`).
- Process cancellation signals the spawned child process group (`terminate_process_group`) rather than global `pkill`.
- mark_news_read/unread DO validate URL via validate_mirror_url in handlers/news.rs.
- Dismissal kinds are allowlisted; signatures length/control-char checked.
- Frontend never passes secrets via argv (uses stdin). Good.

## Audit findings (to verify/expand)
- Backend emits structured JSON error envelopes (`StructuredError`); `parseErrorCode` in `src/api.ts` remains as a fallback when `cockpit.spawn()` rejects directly (e.g. polkit/channel failures).
- sanitizeSearchInput (trim+NFC+slice) is not a shell-safety control; rely on backend validation.

## Commands
- Frontend: npm run typecheck / lint / test
- Backend: cargo build / cargo test (in backend/)