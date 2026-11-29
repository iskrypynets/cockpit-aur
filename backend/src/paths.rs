use std::fs;
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
use std::path::{Path, PathBuf};

/// Helper to get the target UID (handling root with SUDO_USER)
pub fn current_user_uid() -> libc::uid_t {
    let euid = unsafe { libc::geteuid() };
    if euid == 0 {
        if let Ok(sudo_user) = std::env::var("SUDO_USER") {
            if sudo_user != "root" {
                if let Ok(c_user) = std::ffi::CString::new(sudo_user) {
                    let pw = unsafe { libc::getpwnam(c_user.as_ptr()) };
                    if !pw.is_null() {
                        return unsafe { (*pw).pw_uid };
                    }
                }
            }
        }
    }
    euid
}

/// Helper to get the target GID (handling root with SUDO_USER)
fn current_user_gid(uid: libc::uid_t) -> libc::gid_t {
    let pw = unsafe { libc::getpwuid(uid) };
    if !pw.is_null() {
        unsafe { (*pw).pw_gid }
    } else {
        unsafe { libc::getegid() }
    }
}

/// Ensures the directory exists and has mode 0700 (owner-only access).
pub fn ensure_secure_dir(path: &Path) {
    if !path.exists() {
        let mut builder = fs::DirBuilder::new();
        builder.recursive(true);
        builder.mode(0o700);
        let _ = builder.create(path);
    } else if let Ok(meta) = fs::symlink_metadata(path) {
        if meta.is_dir() {
            let mode = meta.permissions().mode();
            if mode & 0o077 != 0 {
                let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o700));
            }
        }
    }

    // If running as root on behalf of a sudo user, chown to that user
    let euid = unsafe { libc::geteuid() };
    let target_uid = current_user_uid();
    if euid == 0 && target_uid != 0 {
        let gid = current_user_gid(target_uid);
        if let Ok(c_path) = std::ffi::CString::new(path.to_string_lossy().as_bytes()) {
            unsafe {
                libc::chown(c_path.as_ptr(), target_uid, gid);
            }
        }
    }
}

/// Returns the user runtime directory for cockpit-aur.
///
/// Priority:
/// 1. `/run/user/<uid>/cockpit-aur` or `$XDG_RUNTIME_DIR/cockpit-aur`
/// 2. `/tmp/cockpit-aur-<uid>`
pub fn runtime_dir() -> PathBuf {
    let uid = current_user_uid();
    let run_dir = PathBuf::from(format!("/run/user/{}", uid));

    let base = if run_dir.is_dir() {
        run_dir.join("cockpit-aur")
    } else if let Ok(xdg) = std::env::var("XDG_RUNTIME_DIR") {
        let p = PathBuf::from(xdg);
        if p.is_dir() {
            p.join("cockpit-aur")
        } else {
            fallback_runtime_dir(uid)
        }
    } else {
        fallback_runtime_dir(uid)
    };

    ensure_secure_dir(&base);
    base
}

fn fallback_runtime_dir(uid: libc::uid_t) -> PathBuf {
    let tmp = std::env::var("TMPDIR").unwrap_or_else(|_| "/tmp".to_string());
    PathBuf::from(tmp).join(format!("cockpit-aur-{}", uid))
}

/// Returns the path to the operation status JSON file.
pub fn operation_file() -> PathBuf {
    runtime_dir().join("operation.json")
}

/// Returns the path to the operation log file.
pub fn log_file() -> PathBuf {
    runtime_dir().join("upgrade.log")
}

/// Returns the path to the operation exit code file.
pub fn exit_code_file() -> PathBuf {
    runtime_dir().join("upgrade.exit")
}

/// Legacy operation file for backwards compatibility.
pub const LEGACY_OPERATION_FILE: &str = "/tmp/cockpit-aur-operation.json";
/// Legacy log file for backwards compatibility.
pub const LEGACY_LOG_FILE: &str = "/tmp/cockpit-aur-upgrade.log";
/// Legacy exit code file for backwards compatibility.
pub const LEGACY_EXIT_CODE_FILE: &str = "/tmp/cockpit-aur-upgrade.exit";

/// Returns the persistent cache directory for cockpit-aur.
///
/// Priority:
/// 1. `$XDG_CACHE_HOME/cockpit-aur`
/// 2. `$HOME/.cache/cockpit-aur`
/// 3. `<runtime_dir>/cache`
pub fn cache_dir() -> PathBuf {
    let base = if let Ok(dir) = std::env::var("XDG_CACHE_HOME") {
        PathBuf::from(dir).join("cockpit-aur")
    } else if let Ok(home) = std::env::var("HOME") {
        if home != "/tmp" {
            PathBuf::from(home).join(".cache/cockpit-aur")
        } else {
            runtime_dir().join("cache")
        }
    } else {
        runtime_dir().join("cache")
    };

    ensure_secure_dir(&base);
    base
}

/// Returns the path to the AUR RPC cache JSON file.
pub fn rpc_cache_file() -> PathBuf {
    cache_dir().join("rpc-cache.json")
}

/// Legacy RPC cache file for backwards compatibility.
pub const LEGACY_RPC_CACHE_FILE: &str = "/tmp/cockpit-aur-rpc-cache.json";

/// Returns the path to the history metadata JSON file.
pub fn history_file() -> PathBuf {
    cache_dir().join("history.json")
}

/// Returns the directory where archived operation logs are stored.
pub fn history_logs_dir() -> PathBuf {
    let dir = cache_dir().join("logs");
    ensure_secure_dir(&dir);
    dir
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_runtime_dir_and_files() {
        let r_dir = runtime_dir();
        assert!(r_dir.exists(), "Runtime dir should exist");
        let meta = fs::metadata(&r_dir).expect("Metadata of runtime dir");
        assert_eq!(meta.permissions().mode() & 0o077, 0, "Dir should be 0700");

        let op_f = operation_file();
        assert_eq!(op_f.parent().unwrap(), &r_dir);
        assert_eq!(op_f.file_name().unwrap(), "operation.json");

        let log_f = log_file();
        assert_eq!(log_f.parent().unwrap(), &r_dir);
        assert_eq!(log_f.file_name().unwrap(), "upgrade.log");

        let exit_f = exit_code_file();
        assert_eq!(exit_f.parent().unwrap(), &r_dir);
        assert_eq!(exit_f.file_name().unwrap(), "upgrade.exit");
    }

    #[test]
    fn test_cache_dir_and_files() {
        let c_dir = cache_dir();
        assert!(c_dir.exists(), "Cache dir should exist");

        let rpc_f = rpc_cache_file();
        assert_eq!(rpc_f.parent().unwrap(), &c_dir);

        let hist_f = history_file();
        assert_eq!(hist_f.parent().unwrap(), &c_dir);

        let hist_logs = history_logs_dir();
        assert!(hist_logs.exists());
        assert_eq!(hist_logs.parent().unwrap(), &c_dir);
    }
}
