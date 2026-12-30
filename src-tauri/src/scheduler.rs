//! Native dated prayer alerts, using the shared offline calculator.
use crate::runtime::{self, Context, Location};
use chrono::{DateTime, NaiveDate, Utc};
use chrono_tz::Tz;
use serde::Deserialize;
use std::{collections::{HashMap, HashSet}, sync::Mutex, thread, time::Duration};
use tauri::{AppHandle, Manager, State};
#[cfg(not(windows))]
use tauri_plugin_notification::NotificationExt;

const PRAYERS: [&str; 7] = ["Qiyaam", "Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"];

fn event_key(prayer: &str) -> String {
    if prayer == "Qiyaam" { "qiyam".into() } else { prayer.to_ascii_lowercase() }
}
const MAX_INTERVAL_MS: i64 = 10_000;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertPreferences {
    location: Location,
    calculation: crate::prayer::Options,
    modes: HashMap<String, String>,
    reciters: HashMap<String, String>,
    default_recording: String,
    default_fajr_recording: String,
    #[serde(default = "enabled_by_default")]
    dua: bool,
    #[serde(default = "enabled_by_default")]
    bismillah: bool,
    #[serde(default = "enabled_by_default")]
    notifications_enabled: bool,
}

fn enabled_by_default() -> bool { true }

#[derive(Default)]
pub struct AlertState(Mutex<Option<AlertPreferences>>);

// Effects: stores normal preferences in native memory. Never sends simulated
// location into normal settings. React persists these preferences as before.
#[tauri::command]
pub fn set_alert_preferences(app: AppHandle, state: State<'_, AlertState>, preferences: AlertPreferences) -> Result<(), String> {
    if !crate::onboarding::completed(&app)? { return Err("Complete first-launch setup first".into()); }
    preferences.location.timezone.parse::<Tz>().map_err(|_| "Invalid time zone for prayer alerts")?;
    if PRAYERS.iter().any(|p| !matches!(preferences.modes.get(&event_key(p)).map(String::as_str), Some("athan" | "notification" | "silent"))) {
        return Err("Invalid prayer alert mode".into());
    }
    let mut saved = state.0.lock().map_err(|_| "Alert preferences unavailable")?;
    let startup = saved.is_none() && preferences.bismillah;
    *saved = Some(preferences);
    drop(saved);
    // Only the first successful preference sync of this process can play startup audio.
    // A webview refresh or tray restore must not play it again.
    if startup {
        if let Err(e) = crate::player::play_startup(&app) {
            eprintln!("Bismillah: {e}");
        }
    }
    Ok(())
}

// Shared snapshot for the UI, tray and Dev jump. Clone before calculating;
// never hold the preference lock during astronomy or notification delivery.
fn preferences(app: &AppHandle) -> Option<AlertPreferences> {
    let state = app.try_state::<AlertState>()?;
    let saved = state.0.lock().ok()?;
    saved.clone()
}
#[cfg(athan_dev)]
pub(crate) fn calculation_options(app: &AppHandle) -> Option<crate::prayer::Options> {
    Some(preferences(app)?.calculation)
}
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleSnapshot {
    pub date: String,
    pub now_ms: i64,
    pub events: Vec<crate::prayer::Event>,
}
pub(crate) fn schedule_snapshot(app: &AppHandle) -> Result<ScheduleSnapshot, String> {
    let prefs = preferences(app).ok_or("Prayer settings not loaded yet")?;
    let context = runtime::effective_context(app, prefs.location);
    let tz: Tz = context.location.timezone.parse().map_err(|_| "Invalid time zone")?;
    let date = context.utc().with_timezone(&tz).date_naive().format("%Y-%m-%d").to_string();
    let events = runtime::events(&context, &prefs.calculation)?;
    Ok(ScheduleSnapshot { date, now_ms: context.now_ms, events })
}
#[tauri::command]
pub fn get_prayer_schedule(app: AppHandle) -> Result<ScheduleSnapshot, String> {
    schedule_snapshot(&app)
}

// Effects: read-only monthly calendar; uses the active Dev or normal location
// and exactly the same calculation preferences as the current timetable.
#[tauri::command]
pub fn get_monthly_prayer_schedule(app: AppHandle, year: i32, month: u32) -> Result<Vec<crate::monthly::CalendarDay>, String> {
    let prefs = preferences(&app).ok_or("Prayer settings not loaded yet")?;
    let context = runtime::effective_context(&app, prefs.location);
    let tz: Tz = context.location.timezone.parse().map_err(|_| "Invalid time zone")?;
    let lat: f64 = context.location.latitude.trim().parse().map_err(|_| "Choose a valid latitude")?;
    let lon: f64 = context.location.longitude.trim().parse().map_err(|_| "Choose a valid longitude")?;
    crate::monthly::calculate(year, month, lat, lon, tz, &prefs.calculation)
}

// Effects: use the current preferences at natural Athan completion. A disabled
// prayer, notification-only prayer, or either reminder never receives dua.
fn dua_allowed(dua: bool, mode: Option<&str>, prayer: &str) -> bool {
    dua && mode == Some("athan") && matches!(prayer, "Fajr" | "Dhuhr" | "Asr" | "Maghrib" | "Isha")
}

pub(crate) fn should_play_dua(app: &AppHandle, prayer: &str) -> bool {
    let state = app.state::<AlertState>();
    let Ok(saved) = state.0.lock() else { return false; };
    saved.as_ref().is_some_and(|p| dua_allowed(p.dua, p.modes.get(&event_key(prayer)).map(String::as_str), prayer))
}

// Effects: detects a prayer crossed since the last tick. Do not replay a
// backlog after startup, sleep, or a large clock adjustment.
fn crossed(previous: i64, now: i64, target: i64) -> bool {
    now > previous && now.saturating_sub(previous) <= MAX_INTERVAL_MS
        && target > previous && target <= now
}

fn same_clock(a: &Context, b: &Context) -> bool {
    a.simulated == b.simulated && a.revision == b.revision &&
        a.location.timezone == b.location.timezone &&
        a.location.latitude == b.location.latitude && a.location.longitude == b.location.longitude
}

fn selected_recording(app: &AppHandle, preferences: &AlertPreferences, prayer: &str) -> Option<String> {
    // Sunrise and Qiyaam are reminders, not recitations. Ignore any stale
    // user-selected reciter for these events and never fall back to an Athan.
    if matches!(prayer, "Sunrise" | "Qiyaam") {
        let id = crate::audio::REMINDER_RECORDING_ID;
        return match crate::audio::recording_path(app, id) {
            Ok(_) => Some(id.to_owned()),
            Err(error) => {
                eprintln!("Fixed reminder sound unavailable: {error}");
                None
            }
        };
    }
    let key = event_key(prayer);
    let category = if prayer == "Fajr" { "fajr" } else { "otherprayers" };
    let default = if category == "fajr" { &preferences.default_fajr_recording } else { &preferences.default_recording };
    let chosen = preferences.reciters.get(&key).filter(|id| id.as_str() != "none");
    // Match the frontend's category-specific override, then its default.
    chosen.into_iter().chain(std::iter::once(default)).find(|id| {
        id.split('/').nth(1) == Some(category) && crate::audio::recording_path(app, id).is_ok()
    }).cloned()
}

// Effects: one message format for both simulated and real prayer events.
fn prayer_message(prayer: &str, target: DateTime<Utc>, tz: Tz) -> String {
    format!("It's time for {prayer} at {}", target.with_timezone(&tz).format("%I:%M %p"))
}

// Effects: show the app's actual icon in the Windows toast content. Embed the
// existing icon at build time and keep a stable PNG path for Notification Center.
#[cfg(windows)]
pub(crate) fn show_prayer_notification(app: &AppHandle, message: &str, with_athan: bool) -> Result<(), String> {
    use tauri_winrt_notification::{IconCrop, Sound, Toast};
    const ICON: &[u8] = include_bytes!("../icons/128x128.png");
    let folder = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let icon = folder.join("athan-notification.png");
    if std::fs::read(&icon).ok().as_deref() != Some(ICON) {
        std::fs::write(&icon, ICON).map_err(|e| e.to_string())?;
    }
    // Installed builds use the installer-registered AUMID. Debug builds have
    // no registered identity by default, so Windows may label them PowerShell.
    let app_id = if cfg!(debug_assertions) { Toast::POWERSHELL_APP_ID }
        else { app.config().identifier.as_str() };
    Toast::new(app_id)
        .title(message)
        .icon(&icon, IconCrop::Square, "Athan")
        // Do not overlap a Windows chime with the Athan. Notification-only
        // mode retains a short system sound.
        .sound(if with_athan { None } else { Some(Sound::Default) })
        .show().map_err(|e| e.to_string())
}

#[cfg(not(windows))]
pub(crate) fn show_prayer_notification(app: &AppHandle, message: &str, _with_athan: bool) -> Result<(), String> {
    app.notification().builder().title(message).show().map_err(|e| e.to_string())
}

// Effects: sends a native Windows notification, independently of audio.
// Silent = neither; notification = toast only; athan = both.
fn alert(app: &AppHandle, preferences: &AlertPreferences, prayer: &str, target: DateTime<Utc>, tz: Tz) {
    let key = event_key(prayer);
    let mode = preferences.modes.get(&key).map(String::as_str).unwrap_or("silent");
    if mode == "silent" { return; }
    let mut with_athan = false;
    if mode == "athan" {
        if let Some(id) = selected_recording(app, preferences, prayer) {
            match crate::player::play_scheduled(app, id, prayer) {
                Ok(()) => with_athan = true,
                Err(e) => eprintln!("Athan audio: {e}"),
            }
        } else { eprintln!("No available recording for {prayer}"); }
    }
    if !preferences.notifications_enabled { return; }
    let message = prayer_message(prayer, target, tz);
    // Keep native toast delivery from blocking the scheduling loop.
    let app = app.clone();
    thread::spawn(move || {
        if let Err(e) = show_prayer_notification(&app, &message, with_athan) {
            eprintln!("Athan notification: {e}");
        }
    });
}

// Effects: checks the shared runtime clock independently of all webviews.
// Dev jumps create a new revision, so the same test prayer can be replayed.
// Normal alerts are deduplicated separately and cannot be repeated by Dev Mode.
pub fn start(app: &AppHandle) {
    app.manage(AlertState::default());
    let app = app.clone();
    thread::spawn(move || {
        let mut previous: Option<(Context, crate::prayer::Options)> = None;
        let mut real_fired: HashSet<(NaiveDate, &'static str)> = HashSet::new();
        let mut dev_fired: HashSet<(NaiveDate, &'static str)> = HashSet::new();
        loop {
            let preferences = app.state::<AlertState>().0.lock().ok().and_then(|p| p.clone());
            if let Some(preferences) = preferences {
                let current = runtime::effective_context(&app, preferences.location.clone());
                if let Ok(tz) = current.location.timezone.parse::<Tz>() {
                    let day = current.utc().with_timezone(&tz).date_naive();
                    if !current.simulated { real_fired.retain(|(date,_)| (*date-day).num_days().abs() <= 3); }
                }
                if let Some((last, last_options)) = previous.as_ref() {
                    if same_clock(last, &current) && last_options == &preferences.calculation {
                        if let Ok(tz) = current.location.timezone.parse::<Tz>() {
                            if current.now_ms > last.now_ms && current.now_ms.saturating_sub(last.now_ms) <= MAX_INTERVAL_MS {
                                if let Ok(events) = runtime::events(&current, &preferences.calculation) {
                                    for event in events {
                                        if crossed(last.now_ms, current.now_ms, event.timestamp_ms) {
                                            let fired = if current.simulated { &mut dev_fired } else { &mut real_fired };
                                            if fired.insert((event.date, event.name)) {
                                                if let Some(target) = DateTime::from_timestamp_millis(event.timestamp_ms) {
                                                    alert(&app, &preferences, event.name, target, tz);
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    } else { dev_fired.clear(); }
                }
                previous = Some((current, preferences.calculation.clone()));
            } else { previous = None; }
            thread::sleep(Duration::from_millis(if previous.is_some() { 500 } else { 1000 }));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dua_requires_enabled_athan_and_obligatory_prayer() {
        for prayer in ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] {
            assert!(dua_allowed(true, Some("athan"), prayer));
            assert!(!dua_allowed(false, Some("athan"), prayer));
            assert!(!dua_allowed(true, Some("notification"), prayer));
            assert!(!dua_allowed(true, Some("silent"), prayer));
        }
        for reminder in ["Sunrise", "Qiyaam"] {
            assert!(!dua_allowed(true, Some("athan"), reminder));
        }
    }
    #[test]
    fn triggers_when_crossing_target_not_just_exact_second() {
        assert!(crossed(999, 1200, 1000));
        assert!(crossed(900, 1000, 1000));
        assert!(!crossed(1000, 1200, 1000));
        assert!(!crossed(1200, 900, 1000));
        assert!(!crossed(0, 60_000, 1000));
    }
    #[test]
    fn notification_uses_exact_requested_text() {
        let target = DateTime::parse_from_rfc3339("2026-12-28T11:24:00Z").unwrap().with_timezone(&Utc);
        let tz: Tz = "America/Toronto".parse().unwrap();
        assert_eq!(prayer_message("Fajr", target, tz), "It's time for Fajr at 06:24 AM");
        assert_eq!(event_key("Qiyaam"), "qiyam");
        assert_eq!(event_key("Sunrise"), "sunrise");
    }
    #[test]
    fn normal_and_simulated_dedup_are_independent() {
        let key = (NaiveDate::from_ymd_opt(2026, 12, 28).unwrap(), "Fajr");
        let mut normal = HashSet::new();
        let mut simulated = HashSet::new();
        assert!(normal.insert(key));
        assert!(!normal.insert(key));
        assert!(simulated.insert(key));
        simulated.clear();
        assert!(simulated.insert(key));
        assert!(!normal.insert(key));
    }
}
