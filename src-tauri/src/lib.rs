// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
//npm run tauri dev

mod audio;
mod desktop;
mod settings;
mod tray_countdown;
mod runtime;
mod player;
mod scheduler;
#[cfg(athan_dev)]
mod dev;

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {name}! You've been greeted from Rust!")
}

pub fn run() {
    let builder = tauri::Builder::default()
        // Register single-instance first; a second launch restores the first window.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            desktop::show_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            #[cfg(athan_dev)]
            dev::setup(app.handle());
            desktop::setup(app)?;
            player::start(app.handle());
            scheduler::start(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            desktop::on_window_event(window, event);
            #[cfg(athan_dev)]
            dev::window_event(window, event);
        });
    #[cfg(athan_dev)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        greet, audio::list_recordings, audio::import_athan, audio::read_recording,
        settings::get_volume, settings::set_volume, tray_countdown::set_tray_schedule,
        scheduler::set_alert_preferences, player::preview_recording,
        player::toggle_playback, player::stop_playback, player::playback_status,
        dev::dev_open, dev::dev_context, dev::dev_status, dev::dev_set, dev::dev_disable, dev::dev_jump,
    ]);
    #[cfg(not(athan_dev))]
    let builder = builder.invoke_handler(tauri::generate_handler![
            greet,
            audio::list_recordings,
            audio::import_athan,
            audio::read_recording,
            settings::get_volume,
            settings::set_volume,
            tray_countdown::set_tray_schedule,
        scheduler::set_alert_preferences, player::preview_recording,
        player::toggle_playback, player::stop_playback, player::playback_status,
        ]);
    builder.run(tauri::generate_context!())
        .expect("error while running Athan");
}
