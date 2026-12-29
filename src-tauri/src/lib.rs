// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
//npm run tauri dev

mod audio;
mod desktop;
mod settings;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {name}!")
}

pub fn run() {
    tauri::Builder::default()

        // Prevent multiple instances of Athan.
        .plugin(tauri_plugin_single_instance::init(
            |app, _args, _cwd| {
                desktop::show_main(app);
            }
        ))

        .plugin(tauri_plugin_opener::init())

        // Initialize the system tray.
        .setup(|app| {
            desktop::setup(app)?;
            Ok(())
        })

        // Intercept window close requests.
        .on_window_event(desktop::on_window_event)

        // Register commands accessible from React.
        .invoke_handler(tauri::generate_handler![
            greet,
            audio::list_recordings,
            audio::import_athan,
            audio::read_recording,
            settings::get_volume,
            settings::set_volume
        ])

        .run(tauri::generate_context!())
        .expect("error while running Athan");
}