# cockpit-aur

A powerful [Cockpit](https://cockpit-project.org/) plugin for Arch Linux package management featuring direct `alpm.rs` integration, official repositories, and complete **AUR** support (with `yay` and `paru`).

Repository: https://github.com/iskrypynets/cockpit-aur

---

## Features

- **Full AUR & Helper Integration**:
  - Search packages across both official Arch Linux repositories (`core`, `extra`, `multilib`) and the AUR.
  - **Topological Dependency Graph Resolution**: Full recursive AUR dependency resolution via ALPM database inspection and AUR RPC. Uses Kahn's algorithm to determine the exact build sequence, tracking compilation stages cleanly without progress jumps.
  - Interactive dependency graph visualization with zoom, pan, and node inspection.
  - Review PKGBUILDs and install scripts with syntax highlighting and diff viewers before building.
  - Real-time build logs with unprivileged `makepkg` execution for maximum security.
  - Automatic detection and support for `yay` and `paru`.
- **System Updates & Lock Safety**:
  - **Isolated Update Checks**: Queries an isolated user sync database directory (`/tmp/checkup-db-${UID}/`), completely eliminating lock contention with system `pacman` and `/var/lib/pacman/db.lck`.
  - **Stale Lock & Download Cleanup**: Automatically detects and purges stale lock files and lingering `.part` downloads from interrupted checks.
  - **Resilient Mirror Handling & Adaptive Timeouts**: 60s ALPM synchronization headroom to gracefully fall back across secondary mirrors. Automatically warns if the mirror list is stale (>30 days) and provides a direct one-click "Open Mirrors" recovery action.
  - Live check for updates with package size, delta calculation, and version comparisons.
  - One-click update application with full polkit/sudo privilege elevation.
  - Arch Linux security advisories and news integration.
- **Package Management**:
  - View installed packages with filtering by install reason (explicit, dependencies, orphans).
  - Inspect detailed package metadata, file lists, and dependency graphs.
- **Repository & Mirror Management**:
  - Test mirror speeds, update `/etc/pacman.d/mirrorlist`, and restore backups.
  - Manage pacman keyring, cache cleanup, and pacsave/pacnew configuration files.
- **Mobile & Remote Resiliency**:
  - **Auto-Wake Session Recovery**: Automatically detects mobile lock/wake and browser tab visibility changes, testing transport health and re-establishing live Cockpit sessions without manual page reloads.
  - Recommended `IdleTimeout=0` drop-in configuration to prevent 90s idle dropouts.
  - Mobile clipboard copy button in terminal views.
- **Internationalization (i18n)**:
  - Full dual localization: English (`en`, default) and Ukrainian (`uk`).
  - Automatic Cockpit locale detection with manual selection persistence.

---

## Installation

### Method 1: Native Arch Linux Package (Recommended)

Build and install directly using standard Arch tools:

```bash
git clone https://github.com/iskrypynets/cockpit-aur.git
cd cockpit-aur
makepkg -si
```

Enable and start Cockpit:
```bash
sudo systemctl enable --now cockpit.socket
```

Open your browser at **[https://localhost:9090](https://localhost:9090)**, log in with your system account, and enable administrative access.

---

### Method 2: Rootless Podman Container (User Service)

If you prefer running the Cockpit web service in an isolated user container:

```bash
# Build the container image
./docker/build.sh

# Install and start the systemd user service
cp docker/cockpit-aur.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now cockpit-aur.service
```

Access the web interface at **[http://localhost:9090/@localhost/aur](http://localhost:9090/@localhost/aur)** without needing password prompts.

---

### Method 3: From Source

Requirements: Rust toolchain, npm, libalpm, system libcurl, pkgconf, and Node.js >= 22.

```bash
sudo pacman -S --needed rust npm curl pkgconf pacman-contrib

# Build backend and frontend
make build

# System-wide install
sudo make install

# Or development install (links into ~/.local)
make devel-install
```

---

### Automated Deployment & Multi-Node Testing

For building native packages, deploying, and running automated health checks across nodes:

```bash
# Deploy to local machine (vampa)
./deploy.sh vampa

# Deploy to remote server (plex)
./deploy.sh plex

# Deploy to all configured nodes and execute 16-point self-test verification
./deploy.sh all
```

---

## Remote & Mobile Tips

- **Session Idle Timeouts**: To prevent Cockpit from frequently dropping sessions when switching mobile apps or locking the screen, set `IdleTimeout=0` in `/etc/cockpit/cockpit.conf` and adjust sudo timeout in `/etc/sudoers.d/`. See [docs/troubleshooting.md](docs/troubleshooting.md) for complete details.
- **Terminal Output Copying**: When using Cockpit on a phone or tablet, use the floating **Copy** button in **Tools → Terminal** to quickly copy command output or active selections to the clipboard.

---

## Security Guarantees

- **Unprivileged AUR builds**: `makepkg` is always executed under an unprivileged user account. Root access is strictly rejected for AUR builds.
- **PKGBUILD Inspection**: Users can inspect and review all PKGBUILD scripts before initiating builds.
- **Integrity**: Standard ALPM and pacman cryptographic signature verification is enforced.

---

## Acknowledgments

This project builds upon the foundation of [**cockpit-pacman**](https://github.com/pfeifferj/cockpit-pacman). Many thanks to [Josephine Pfeiffer](https://github.com/pfeifferj) and all contributors of the original project for their work on the core `alpm.rs` integration and Cockpit package management UI.

---

## License

GPL-3.0-only
