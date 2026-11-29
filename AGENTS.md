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
- `aur-upgrade` in main.rs splits comma list into Vec<String> but does NOT call
  validate_package_name on each element (only Install path validates). Worth hardening.
- mark_news_read/unread DO validate URL via validate_mirror_url in handlers/news.rs.
- Dismissal kinds are allowlisted; signatures length/control-char checked.
- Frontend never passes secrets via argv (uses stdin). Good.

## Audit findings (to verify/expand)
- aur-upgrade package list unvalidated (backend/src/main.rs ~592-611).
- Consider validating helper name against allowlist {yay, paru} (already filtered in runner).
- parseErrorCode in src/api.ts is substring-based; fragile but not a vuln.
- sanitizeSearchInput (trim+NFC+slice) is not a shell-safety control; rely on backend validation.

## Commands
- Frontend: npm run typecheck / lint / test
- Backend: cargo build / cargo test (in backend/)