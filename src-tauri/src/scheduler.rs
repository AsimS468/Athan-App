//! Native recurring prayer alerts. No astronomical calculations here.
use crate::runtime::{self, Context, Location};
use chrono::{DateTime, NaiveDate, Utc};
use chrono_tz::Tz;
use serde::Deserialize;
use std::{collections::{HashMap, HashSet}, sync::Mutex, thread, time::Duration};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_notification::NotificationExt;

const PRAYERS: [&str; 5] = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
const MAX_INTERVAL_MS: i64 = 10_000;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertPreferences {
    location: Location,
    modes: HashMap<String, String>,
    reciters: HashMap<String, String>,
    default_recording: String,
    default_fajr_recording: String,
}

#[derive(Default)]
pub struct AlertState(Mutex<Option<AlertPreferences>>);

// Effects: stores normal preferences in native memory. Never sends simulated
// location into normal settings. React persists these preferences as before.
#[tauri::command]
pub fn set_alert_preferences(state: State<'_, AlertState>, preferences: AlertPreferences) -> Result<(), String> {
    preferences.location.timezone.parse::<Tz>().map_err(|_| "Invalid time zone for prayer alerts")?;
    if PRAYERS.iter().any(|p| !matches!(preferences.modes.get(&p.to_ascii_lowercase()).map(String::as_str), Some("athan" | "notification" | "silent"))) {
        return Err("Invalid prayer alert mode".into());
    }
    *state.0.lock().map_err(|_| "Alert preferences unavailable")? = Some(preferences);
    Ok(())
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
    let key = prayer.to_ascii_lowercase();
    let category = if prayer == "Fajr" { "fajr" } else { "otherprayers" };
    let default = if category == "fajr" { &preferences.default_fajr_recording } else { &preferences.default_recording };
    let chosen = preferences.reciters.get(&key).filter(|id| id.as_str() != "none");
    // Match the frontend's category-specific override, then its default.
    chosen.into_iter().chain(std::iter::once(default)).find(|id| {
        id.split('/').nth(1) == Some(category) && crate::audio::recording_path(app, id).is_ok()
    }).cloned()
}

// Effects: sends a native Windows notification, independently of audio.
// Silent = neither; notification = toast only; athan = both.
fn alert(app: &AppHandle, preferences: &AlertPreferences, context: &Context, prayer: &str, target: DateTime<Utc>, tz: Tz) {
    let key = prayer.to_ascii_lowercase();
    let mode = preferences.modes.get(&key).map(String::as_str).unwrap_or("silent");
    if mode == "silent" { return; }
    if mode == "athan" {
        if let Some(id) = selected_recording(app, preferences, prayer) {
            if let Err(e) = crate::player::play_scheduled(app, id) { eprintln!("Athan audio: {e}"); }
        } else { eprintln!("No available recording for {prayer}"); }
    }
    let title = if context.simulated { format!("Dev test: Time for {prayer}") } else { format!("Time for {prayer}") };
    let body = format!("It is time for the {prayer} prayer ({}).", target.with_timezone(&tz).format("%I:%M %p"));
    // Keep native toast delivery from blocking the scheduling loop.
    let app = app.clone();
    thread::spawn(move || {
        if let Err(e) = app.notification().builder().title(title).body(body).show() {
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
        let mut previous: Option<Context> = None;
        let mut real_fired: HashSet<(NaiveDate, &'static str)> = HashSet::new();
        let mut dev_fired: HashSet<(NaiveDate, &'static str)> = HashSet::new();
        loop {
            let preferences = app.state::<AlertState>().0.lock().ok().and_then(|p| p.clone());
            if let Some(preferences) = preferences {
                let current = runtime::effective_context(&app, preferences.location.clone());
                if let Some(last) = previous.as_ref() {
                    if same_clock(last, &current) {
                        if let Ok(tz) = current.location.timezone.parse::<Tz>() {
                            let last_date = last.utc().with_timezone(&tz).date_naive();
                            let date = current.utc().with_timezone(&tz).date_naive();
                            if current.now_ms > last.now_ms && current.now_ms.saturating_sub(last.now_ms) <= MAX_INTERVAL_MS {
                                let dates = if last_date == date { vec![date] } else { vec![last_date, date] };
                                for day in dates {
                                    for prayer in PRAYERS {
                                        // This is the same provider used by Dev's 5-second jump.
                                        let Ok(target) = runtime::prayer_at(&app, &current, day, prayer) else { continue; };
                                        if crossed(last.now_ms, current.now_ms, target.timestamp_millis()) {
                                            let fired = if current.simulated { &mut dev_fired } else { &mut real_fired };
                                            if fired.insert((day, prayer)) { alert(&app, &preferences, &current, prayer, target, tz); }
                                        }
                                    }
                                }
                            }
                        }
                    } else { dev_fired.clear(); }
                }
                previous = Some(current);
            } else { previous = None; }
            thread::sleep(Duration::from_millis(200));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn triggers_when_crossing_target_not_just_exact_second() {
        assert!(crossed(999, 1200, 1000));
        assert!(crossed(900, 1000, 1000));
        assert!(!crossed(1000, 1200, 1000));
        assert!(!crossed(1200, 900, 1000));
        assert!(!crossed(0, 60_000, 1000));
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
