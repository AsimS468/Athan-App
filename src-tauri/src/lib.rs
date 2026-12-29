// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
//npm run tauri dev

mod audio;
mod desktop;
mod settings;
mod tray_countdown;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {name}! You've been greeted from Rust!")
}

pub fn run() {
    tauri::Builder::default()
        // Register single-instance first; a second launch restores the first window.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            desktop::show_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            desktop::setup(app)?;
            Ok(())
        })
        .on_window_event(desktop::on_window_event)
        .invoke_handler(tauri::generate_handler![
            greet,
            audio::list_recordings,
            audio::import_athan,
            audio::read_recording,
            settings::get_volume,
            settings::set_volume,
            tray_countdown::set_tray_schedule,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Athan");
}
