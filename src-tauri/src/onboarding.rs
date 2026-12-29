//! First-launch state and native startup/notification controls.
use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_autostart::ManagerExt;

fn config_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let root = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(if cfg!(debug_assertions) { root.join("dev").join(name) } else { root.join(name) })
}
fn main_only(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" { Ok(()) } else { Err("Main window required".into()) }
}
pub fn completed(app: &AppHandle) -> Result<bool, String> {
    let path = config_path(app, "setup-complete-v1")?;
    match fs::read(&path) {
        Ok(bytes) => Ok(bytes == b"complete\n"),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.to_string()),
    }
}
#[tauri::command]
pub fn setup_completed(app: AppHandle, window: WebviewWindow) -> Result<bool, String> {
    main_only(&window)?;
    completed(&app)
}
fn change_autostart(app: &AppHandle, enabled: bool) -> Result<(), String> {
    let manager = app.autolaunch();
    let current = manager.is_enabled().map_err(|e| e.to_string())?;
    if current != enabled {
        (if enabled { manager.enable() } else { manager.disable() }).map_err(|e| e.to_string())?;
    }
    Ok(())
}
#[tauri::command]
pub fn set_launch_on_startup(app: AppHandle, window: WebviewWindow, enabled: bool) -> Result<(), String> {
    main_only(&window)?;
    change_autostart(&app, enabled)
}
#[tauri::command]
pub fn launch_on_startup_status(app: AppHandle, window: WebviewWindow) -> Result<bool, String> {
    main_only(&window)?;
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}
#[tauri::command]
pub fn finish_setup(app: AppHandle, window: WebviewWindow, auto_start: bool) -> Result<(), String> {
    main_only(&window)?;
    if completed(&app)? { return Ok(()); }
    change_autostart(&app, auto_start)?;
    crate::settings::set_volume(app.clone(), 50)?;
    let path = config_path(&app, "setup-complete-v1")?;
    fs::create_dir_all(path.parent().ok_or("No config directory")?).map_err(|e| e.to_string())?;
    fs::write(path, b"complete\n").map_err(|e| e.to_string())
}
#[tauri::command]
pub fn test_setup_notification(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    main_only(&window)?;
    crate::scheduler::show_prayer_notification(&app, "Athan notifications are ready", false)
}

// Only built when Dev Mode is available. Reset is performed on the next process
// startup before the audio player, scheduler or main UI initializes.
#[cfg(athan_dev)]
pub(crate) fn reset_pending(app: &AppHandle) -> Result<PathBuf, String> {
    config_path(app, "factory-reset-pending-v1")
}
#[cfg(athan_dev)]
pub(crate) fn clear_setup(app: &AppHandle) -> Result<(), String> {
    change_autostart(app, false)?;
    for name in ["setup-complete-v1", "volume.json", "volume.json.tmp"] {
        match fs::remove_file(config_path(app, name)?) {
            Ok(()) => {},
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {},
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok(())
}
