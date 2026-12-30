//! The main WebView is disposable; native services have process lifetime.
use std::{sync::atomic::{AtomicBool, AtomicU64, Ordering}, thread, time::{Duration, Instant}};
use crate::resource_manager::{self, Mode};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, WebviewWindowBuilder};

#[derive(Default)]
pub struct MainUi {
    ready: AtomicBool,
    idle: AtomicBool,
    creating: AtomicBool,
    generation: AtomicU64,
    close_ticket: AtomicU64,
    pending_close: AtomicU64,
}
fn main_only(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" { Ok(()) } else { Err("Main window required".into()) }
}
#[tauri::command]
pub fn main_ui_visible(window: WebviewWindow) -> Result<bool, String> {
    main_only(&window)?;
    Ok(window.is_visible().map_err(|e| e.to_string())? && !window.is_minimized().map_err(|e| e.to_string())?)
}
// Effects: frontend sends only transitions between active and idle.
#[tauri::command]
pub fn main_ui_idle(window: WebviewWindow, state: State<'_, MainUi>, idle: bool) -> Result<(), String> {
    main_only(&window)?;
    state.idle.store(idle, Ordering::Release);
    Ok(())
}
#[tauri::command]
pub fn main_ui_ready(window: WebviewWindow, state: State<'_, MainUi>) -> Result<(), String> {
    main_only(&window)?;
    if state.ready.swap(true, Ordering::AcqRel) { return Ok(()); }
    if let Err(e) = window.show() {
        state.ready.store(false, Ordering::Release);
        return Err(e.to_string());
    }
    state.idle.store(false, Ordering::Release);
    let _ = window.set_focus();
    Ok(())
}

// Effects: hide immediately, then let React finish outstanding settings writes
// before destroying its WebView. An unfinished wizard is deliberately retained.
pub fn request_close(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return; };
    let state = app.state::<MainUi>();
    if let Err(e) = window.hide() { resource_manager::log(app, &format!("Hide failed: {e}")); return; }
    if !crate::onboarding::completed(app).unwrap_or(false) || !state.ready.load(Ordering::Acquire) {
        resource_manager::log(app, "Hidden: setup/startup not finished; retaining window");
        return;
    }
    let ticket = state.close_ticket.fetch_add(1, Ordering::AcqRel) + 1;
    state.pending_close.store(ticket, Ordering::Release);
    resource_manager::log(app, &format!("Close requested, waiting for saved preferences (ticket {ticket})"));
    // If JS is unavailable or cannot flush, the window stays hidden instead of
    // risking a lost preference or an incomplete import.
    if let Err(e) = window.emit("athan-close-ui", ticket) { eprintln!("Close preparation: {e}"); }
}
#[tauri::command]
pub fn main_ui_close_ready(window: WebviewWindow, state: State<'_, MainUi>, ticket: u64) -> Result<(), String> {
    main_only(&window)?;
    if ticket == 0 || state.pending_close.compare_exchange(ticket, 0, Ordering::AcqRel, Ordering::Acquire).is_err() { return Ok(()); }
    if window.is_visible().map_err(|e| e.to_string())? { return Ok(()); }
    state.ready.store(false, Ordering::Release);
    state.generation.fetch_add(1, Ordering::AcqRel);
    if let Err(e) = window.destroy() {
        state.ready.store(true, Ordering::Release);
        resource_manager::log(window.app_handle(), &format!("WebView destruction failed: {e}"));
        monitor(window.app_handle(), window.clone());
        return Err(e.to_string());
    }
    resource_manager::log(window.app_handle(), &format!("{:?}: main WebView destruction requested successfully (ticket {ticket})", Mode::Tray));
    Ok(())
}

// Effects: restore the existing minimized window or recreate it from the exact
// configured main-window options. Windows creation runs off the event thread.
pub fn show_main(app: &AppHandle) {
    let Some(state) = app.try_state::<MainUi>() else { return; };
    state.pending_close.store(0, Ordering::Release);
    if let Some(window) = app.get_webview_window("main") {
        if state.ready.load(Ordering::Acquire) {
            state.idle.store(false, Ordering::Release);
            resource_manager::apply(&window, Mode::Active);
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
        return;
    }
    if state.creating.swap(true, Ordering::AcqRel) { return; }
    let app = app.clone();
    thread::spawn(move || {
        let state = app.state::<MainUi>();
        let result = (|| -> tauri::Result<WebviewWindow> {
            let config = app.config().app.windows.iter().find(|c| c.label == "main")
                .expect("main window must be configured");
            state.ready.store(false, Ordering::Release);
            state.idle.store(false, Ordering::Release);
            WebviewWindowBuilder::from_config(&app, config)?
                .visible(false)
                .initialization_script("window.__ATHAN_REOPENED__ = true;")
                .build()
        })();
        match result {
            Ok(window) => { resource_manager::log(&app, "Main WebView recreated"); monitor(&app, window); },
            Err(e) => eprintln!("Cannot recreate Athan window: {e}"),
        }
        state.creating.store(false, Ordering::Release);
    });
}

// One worker per existing main WebView; no visibility polling in tray-only mode.
fn monitor(app: &AppHandle, window: WebviewWindow) {
    let generation = app.state::<MainUi>().generation.fetch_add(1, Ordering::AcqRel) + 1;
    let app = app.clone();
    thread::spawn(move || {
        let mut previous = None;
        let mut previous_mode = None;
        let mut retry = Instant::now();
        let mut seen_ticket = 0;
        let mut pending_since = Instant::now();
        let mut warned = false;
        loop {
            let state = app.state::<MainUi>();
            if state.generation.load(Ordering::Acquire) != generation { break; }
            let (Ok(visible), Ok(minimized)) = (window.is_visible(), window.is_minimized()) else { break; };
            let active = visible && !minimized;
            if previous != Some(active) {
                let _ = window.emit("athan-window-visibility", active);
                previous = Some(active);
            }
            let mode = resource_manager::mode(state.ready.load(Ordering::Acquire), active, state.idle.load(Ordering::Acquire));
            if previous_mode != Some(mode) {
                resource_manager::log(&app, &format!("Mode: {mode:?}"));
                resource_manager::apply(&window, mode);
                previous_mode = Some(mode);
            }
            // Re-send a lost close event, including after a slow import or write.
            // Never destroy on a timeout: pending settings must remain safe.
            let ticket = state.pending_close.load(Ordering::Acquire);
            if ticket != seen_ticket {
                seen_ticket = ticket;
                pending_since = Instant::now();
                warned = false;
            }
            if ticket != 0 && !warned && pending_since.elapsed() >= Duration::from_secs(10) {
                resource_manager::log(&app, "Close still awaiting frontend acknowledgement; hidden WebView retained safely");
                warned = true;
            }
            if !visible && ticket != 0 && retry.elapsed() >= Duration::from_secs(2) {
                let _ = window.emit("athan-close-ui", ticket);
                retry = Instant::now();
            }
            thread::sleep(Duration::from_millis(if active { 120 } else { 180 }));
        }
    });
}
pub fn start(app: &AppHandle) {
    app.manage(MainUi::default());
    resource_manager::log(app, "Resource manager started");
    if let Some(window) = app.get_webview_window("main") { monitor(app, window); }
}
