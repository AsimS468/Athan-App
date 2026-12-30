mod audio;
mod desktop;
mod settings;
mod tray_countdown;
mod runtime;
mod prayer;
mod monthly;
mod motion;
mod player;
mod scheduler;
mod onboarding;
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
        .plugin(tauri_plugin_autostart::Builder::new().app_name(if cfg!(debug_assertions) { "Athan-dev" } else { "Athan" }).build())
        .setup(|app| {
            #[cfg(athan_dev)]
            {
                dev::reset::apply_pending(app.handle()).map_err(std::io::Error::other)?;
                dev::setup(app.handle());
            }
            desktop::setup(app)?;
            player::start(app.handle());
            scheduler::start(app.handle());
            motion::start(app.handle());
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
        settings::get_volume, settings::set_volume, scheduler::get_prayer_schedule, scheduler::get_monthly_prayer_schedule,
        motion::main_ui_ready, motion::main_ui_visible,
        scheduler::set_alert_preferences, player::preview_recording,
        onboarding::setup_completed, onboarding::finish_setup, onboarding::test_setup_notification,
        onboarding::set_launch_on_startup, onboarding::launch_on_startup_status,
        player::toggle_playback, player::stop_playback, player::playback_status,
        dev::dev_open, dev::dev_context, dev::dev_status, dev::dev_set, dev::dev_disable, dev::dev_jump, dev::reset::dev_factory_reset,
    ]);
    #[cfg(not(athan_dev))]
    let builder = builder.invoke_handler(tauri::generate_handler![
            greet,
            audio::list_recordings,
            audio::import_athan,
            audio::read_recording,
            settings::get_volume,
            settings::set_volume,
            scheduler::get_prayer_schedule, scheduler::get_monthly_prayer_schedule,
        motion::main_ui_ready, motion::main_ui_visible,
        scheduler::set_alert_preferences, player::preview_recording,
        onboarding::setup_completed, onboarding::finish_setup, onboarding::test_setup_notification,
        onboarding::set_launch_on_startup, onboarding::launch_on_startup_status,
        player::toggle_playback, player::stop_playback, player::playback_status,
        ]);
    builder.run(tauri::generate_context!())
        .expect("error while running Athan");
}
