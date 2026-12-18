/*
 * motd-refresh.js — On-demand MOTD shell script runner for Cockpit Overview.
 *
 * Whenever the Overview page is opened (or becomes visible again after page/tab
 * navigation), checks for executable MOTD shell scripts in /opt/arch-motd/*.sh
 * and /etc/update-motd.d/*, runs them in lexical order, updates /etc/motd
 * atomically when administrative access is active (triggering Cockpit's native
 * cockpit.file("/etc/motd").watch listener), and applies a direct DOM fallback
 * so Limited-access (non-root) sessions also see live kernel & uptime data.
 */
(function () {
    "use strict";

    if (typeof cockpit === "undefined" || typeof cockpit.spawn !== "function") {
        return;
    }

    var RUNNER_SCRIPT = [
        'found=0',
        'out=""',
        'before=""',
        '[ -r /etc/motd ] && before=$(cat /etc/motd 2>/dev/null || true)',
        'for s in /opt/arch-motd/*.sh /etc/update-motd.d/*; do',
        '  [ -f "$s" ] && [ -x "$s" ] || continue',
        '  case "${s##*/}" in',
        '    .*|*~|*.bak|*.orig|*.pacnew|*.pacsave|*.disabled) continue ;;',
        '  esac',
        '  found=1',
        '  chunk=$("$s" --stdout 2>/dev/null || "$s" 2>/dev/null || true)',
        '  if [ -n "$chunk" ]; then',
        '    if [ -n "$out" ]; then',
        '      out="$out',
        '$chunk"',
        '    else',
        '      out="$chunk"',
        '    fi',
        '  fi',
        'done',
        '[ "$found" -eq 1 ] || exit 0',
        'if [ -z "$out" ] && [ -r /etc/motd ]; then',
        '  after=$(cat /etc/motd 2>/dev/null || true)',
        '  [ "$after" != "$before" ] && out="$after"',
        'fi',
        '[ -n "$out" ] || exit 0',
        'if [ -w /etc/motd ] || [ -w /etc ]; then',
        '  if tmp=$(mktemp /etc/.motd.tmp.XXXXXX 2>/dev/null); then',
        '    chmod 0644 "$tmp" 2>/dev/null || true',
        '    printf "%s\\n" "$out" > "$tmp"',
        '    mv -f "$tmp" /etc/motd 2>/dev/null || rm -f "$tmp"',
        '  elif [ -w /etc/motd ]; then',
        '    printf "%s\\n" "$out" > /etc/motd',
        '  fi',
        'fi',
        'printf "%s\\n" "$out"'
    ].join("\n");

    var inFlight = false;
    var rerunPending = false;
    var pendingObserver = null;

    function normalizeMotd(text) {
        return text.trimEnd().replace(/^\s*\n/, "");
    }

    function writeMotdDom(el, normalized) {
        // Update existing React Text node in place so React's fiber reference stays valid.
        if (el.firstChild && el.firstChild.nodeType === 3 && el.childNodes.length === 1) {
            if (el.firstChild.nodeValue !== normalized) {
                el.firstChild.nodeValue = normalized;
            }
        } else if (el.textContent !== normalized) {
            el.textContent = normalized;
        }
    }

    function applyDomFallback(rawOutput) {
        if (!rawOutput) return;
        var normalized = normalizeMotd(rawOutput);
        if (!normalized) return;

        try {
            if (cockpit.localStorage && cockpit.localStorage.getItem("dismissed-motd") === normalized) {
                return;
            }
        } catch (_e) {
            // Ignore storage access errors
        }

        var el = document.getElementById("motd");
        if (el) {
            writeMotdDom(el, normalized);
            return;
        }

        if (typeof MutationObserver === "undefined") return;
        if (pendingObserver) {
            pendingObserver.disconnect();
            pendingObserver = null;
        }

        var root = document.getElementById("overview") || document.documentElement;
        var obs = new MutationObserver(function () {
            var target = document.getElementById("motd");
            if (target) {
                obs.disconnect();
                if (pendingObserver === obs) pendingObserver = null;
                writeMotdDom(target, normalized);
            }
        });
        pendingObserver = obs;
        obs.observe(root, { childList: true, subtree: true });
        setTimeout(function () {
            if (pendingObserver === obs) {
                obs.disconnect();
                pendingObserver = null;
            }
        }, 3000);
    }

    function refreshMotd() {
        if (inFlight) {
            rerunPending = true;
            return;
        }
        inFlight = true;
        rerunPending = false;

        cockpit.spawn(["/bin/sh", "-c", RUNNER_SCRIPT], {
            superuser: "try",
            err: "ignore"
        })
            .then(function (output) {
                applyDomFallback(output);
            })
            .catch(function () {
                // Ignore failure if shell scripts are absent or session is closing
            })
            .finally(function () {
                inFlight = false;
                if (rerunPending && !cockpit.hidden) {
                    rerunPending = false;
                    refreshMotd();
                } else {
                    rerunPending = false;
                }
            });
    }

    function init() {
        var wasHidden = Boolean(cockpit.hidden);
        if (!wasHidden) {
            refreshMotd();
        }

        cockpit.addEventListener("visibilitychange", function () {
            var nowHidden = Boolean(cockpit.hidden);
            if (wasHidden && !nowHidden) {
                refreshMotd();
            }
            wasHidden = nowHidden;
        });

        // If user elevates to Administrative access while on Overview, persist fresh /etc/motd on disk too.
        if (typeof cockpit.permission === "function") {
            try {
                var adminPerm = cockpit.permission({ admin: true });
                var prevAllowed = adminPerm.allowed;
                adminPerm.addEventListener("changed", function () {
                    if (adminPerm.allowed && prevAllowed === false && !cockpit.hidden) {
                        refreshMotd();
                    }
                    prevAllowed = adminPerm.allowed;
                });
            } catch (_e) {
                // Ignore if permission API unavailable
            }
        }
    }

    if (cockpit.transport && typeof cockpit.transport.wait === "function") {
        cockpit.transport.wait(init);
    } else {
        init();
    }
})();
