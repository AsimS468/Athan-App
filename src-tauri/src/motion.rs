//! Native window lifecycle; keeps the Rust scheduler and player running.
use std::{sync::atomic::{AtomicBool, Ordering}, thread, time::Duration};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

#[derive(Default)]
pub struct MainUi(AtomicBool);

fn main_only(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" { Ok(()) } else { Err("Main window required".into()) }
}

// Effects: return native window visibility, excluding minimized windows.
#[tauri::command]
pub fn main_ui_visible(window: WebviewWindow) -> Result<bool, String> {
    main_only(&window)?;
    Ok(window.is_visible().map_err(|e| e.to_string())?
        && !window.is_minimized().map_err(|e| e.to_string())?)
}

// Effects: show the initially hidden main window after the frontend is ready.
// Modifies: the process-local startup flag and native main window visibility.
#[tauri::command]
pub fn main_ui_ready(window: WebviewWindow, state: State<'_, MainUi>) -> Result<(), String> {
    main_only(&window)?;
    if state.0.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_err() {
        return Ok(());
    }
    if let Err(e) = window.show() {
        state.0.store(false, Ordering::Release);
        return Err(e.to_string());
    }
    let _ = window.set_focus();
    Ok(())
}

// Effects: emit on actual visibility changes only, not ordinary focus changes.
// The native worker runs even when the WebView's JavaScript is throttled.
pub fn start(app: &AppHandle) {
    app.manage(MainUi::default());
    let app = app.clone();
    thread::spawn(move || {
        let mut previous: Option<bool> = None;
        loop {
            let Some(window) = app.get_webview_window("main") else { break; };
            if let (Ok(visible), Ok(minimized)) = (window.is_visible(), window.is_minimized()) {
                let active = visible && !minimized;
                if previous != Some(active) {
                    let _ = app.emit("athan-window-visibility", active);
                    previous = Some(active);
                }
            }
            thread::sleep(Duration::from_millis(80));
        }
    });
}
