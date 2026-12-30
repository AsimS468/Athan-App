//! Resource policy for the main WebView. Native prayer/audio services are independent.
use tauri::{AppHandle, Manager, WebviewWindow};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode { Starting, Active, Idle, Hidden, Tray }

// Effects: records only transitions, not polling ticks. Keep the log bounded.
pub fn log(app: &AppHandle, message: &str) {
    use std::{fs, io::Write};
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let Ok(_guard) = LOCK.lock() else { return; };
    let Ok(dir) = app.path().app_cache_dir() else { return; };
    if fs::create_dir_all(&dir).is_err() { return; }
    let path = dir.join(if cfg!(debug_assertions) { "resource-dev.log" } else { "resource.log" });
    let truncate = fs::metadata(&path).map(|m| m.len() > 64 * 1024).unwrap_or(false);
    if let Ok(mut file) = fs::OpenOptions::new().create(true).write(true).append(!truncate).truncate(truncate).open(path) {
        let _ = writeln!(file, "{} {message}", chrono::Utc::now().to_rfc3339());
    }
}

// Effects: selects the resource policy; a hidden window is never treated as active.
pub fn mode(ready: bool, visible: bool, idle: bool) -> Mode {
    if !ready { Mode::Starting } else if !visible { Mode::Hidden }
    else if idle { Mode::Idle } else { Mode::Active }
}

// Effects: ask WebView2 to use less memory without imposing a hard working-set
// cap, paging out native audio or suspending JS while preferences are being saved.
// Microsoft recommends choosing either memory targets or TrySuspend/Resume.
#[cfg(windows)]
pub fn apply(window: &WebviewWindow, mode: Mode) {
    use windows_core::Interface;
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL};
    if matches!(mode, Mode::Starting | Mode::Tray) { return; }
    let app = window.app_handle().clone();
    let report = app.clone();
    if let Err(e) = window.with_webview(move |webview| unsafe {
        let result = (|| -> windows_core::Result<()> {
            let core = webview.controller().CoreWebView2()?;
            let core19 = core.cast::<ICoreWebView2_19>()?;
            let level = if mode == Mode::Active { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW };
            core19.SetMemoryUsageTargetLevel(level)
        })();
        match result {
            Ok(()) => log(&app, &format!("{mode:?}: WebView2 memory target accepted (best effort)")),
            Err(e) => log(&app, &format!("{mode:?}: WebView2 memory target unavailable: {e}")),
        }
    }) { log(&report, &format!("WebView2 access failed: {e}")); }
}
#[cfg(not(windows))]
pub fn apply(window: &WebviewWindow, mode: Mode) {
    log(window.app_handle(), &format!("{mode:?}: platform does not use WebView2"));
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn policy_priority() {
        assert_eq!(mode(false, false, true), Mode::Starting);
        assert_eq!(mode(true, false, false), Mode::Hidden);
        assert_eq!(mode(true, false, true), Mode::Hidden);
        assert_eq!(mode(true, true, true), Mode::Idle);
        assert_eq!(mode(true, true, false), Mode::Active);
    }
}
