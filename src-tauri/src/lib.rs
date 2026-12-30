// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
//npm run tauri dev
mod audio;
mod cities;
mod desktop;
#[cfg(athan_dev)]
mod dev;
mod monthly;
mod motion;
mod onboarding;
mod player;
mod prayer;
mod resource_manager;
mod runtime;
mod scheduler;
mod settings;
mod tray_countdown;
use tauri::Manager;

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
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .app_name(if cfg!(debug_assertions) {
                    "Athan-dev"
                } else {
                    "Athan"
                })
                .build(),
        )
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
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                resource_manager::log(window.app_handle(), "Main window Destroyed event received");
            }
            #[cfg(athan_dev)]
            dev::window_event(window, event);
        });
    #[cfg(athan_dev)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        greet,
        audio::list_recordings,
        audio::import_athan,
        audio::read_recording,
        settings::get_volume,
        settings::set_volume,
        scheduler::get_prayer_schedule,
        scheduler::get_monthly_prayer_schedule,
        motion::main_ui_ready,
        motion::main_ui_visible,
        motion::main_ui_close_ready,
        motion::main_ui_idle,
        cities::city_metadata,
        cities::search_cities,
        cities::nearest_city,
        scheduler::set_alert_preferences,
        player::preview_recording,
        onboarding::setup_completed,
        onboarding::finish_setup,
        onboarding::test_setup_notification,
        onboarding::set_launch_on_startup,
        onboarding::launch_on_startup_status,
        player::toggle_playback,
        player::stop_playback,
        player::playback_status,
        dev::dev_open,
        dev::dev_context,
        dev::dev_status,
        dev::dev_set,
        dev::dev_disable,
        dev::dev_jump,
        dev::reset::dev_factory_reset,
    ]);
    #[cfg(not(athan_dev))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        greet,
        audio::list_recordings,
        audio::import_athan,
        audio::read_recording,
        settings::get_volume,
        settings::set_volume,
        scheduler::get_prayer_schedule,
        scheduler::get_monthly_prayer_schedule,
        motion::main_ui_ready,
        motion::main_ui_visible,
        motion::main_ui_close_ready,
        motion::main_ui_idle,
        cities::city_metadata,
        cities::search_cities,
        cities::nearest_city,
        scheduler::set_alert_preferences,
        player::preview_recording,
        onboarding::setup_completed,
        onboarding::finish_setup,
        onboarding::test_setup_notification,
        onboarding::set_launch_on_startup,
        onboarding::launch_on_startup_status,
        player::toggle_playback,
        player::stop_playback,
        player::playback_status,
    ]);
    let app = builder
        .build(tauri::generate_context!())
        .expect("error while building Athan");
    app.run(|_app, event| {
        if let tauri::RunEvent::ExitRequested {
            code: None, api, ..
        } = event
        {
            // Closing the last window does not terminate native services.
            // Explicit Exit and the developer restart have a programmatic code.
            api.prevent_exit();
        }
    });
}
