use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Manager, Window, WindowEvent,
};

// Effects: restores the existing main window rather than creating another one.
pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

// Effects: creates the system tray icon and its Open Athan / Exit menu.
pub fn setup(app: &App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open_athan", "Open Athan", true, None::<&str>)?;
    let exit = MenuItem::with_id(app, "exit_athan", "Exit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &exit])?;

    let mut tray = TrayIconBuilder::with_id("athan-tray")
        .tooltip("Athan - Loading prayer times...")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open_athan" => show_main(app),
            "exit_athan" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event {
                show_main(tray.app_handle());
            }
        });

    // Reuse the icon configured in the existing Tauri project.
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    let tray = tray.build(app)?;
    // Keep a handle for the lifetime of the application.
    app.manage(tray);
    app.manage(crate::tray_countdown::TraySchedule::default());
    crate::tray_countdown::start(app.handle().clone());
    Ok(())
}

// Effects: closing the main window hides it without terminating the process.
// Other windows retain their normal close behavior.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if window.label() == "main" {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}
