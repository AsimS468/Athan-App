use chrono::{Local, Timelike, Utc};
use chrono_tz::Tz;
use serde::Deserialize;
use std::{sync::Mutex, thread, time::Duration};
use tauri::{AppHandle, Manager, State};

#[derive(Deserialize)]
pub struct PrayerTime {
    name: String,
    time: String,
}

struct Prayer {
    name: String,
    seconds: u32,
}

#[derive(Default)]
struct Schedule {
    timezone: Option<Tz>,
    prayers: Vec<Prayer>,
}

// The native worker reads this state, even while the GUI is hidden.
#[derive(Default)]
pub struct TraySchedule(Mutex<Schedule>);

// Effects: replaces the native schedule with the same times used by React.
// An invalid time zone falls back to the system clock, as in the current UI.
#[tauri::command]
pub fn set_tray_schedule(
    state: State<'_, TraySchedule>,
    timezone: String,
    prayers: Vec<PrayerTime>,
) -> Result<(), String> {
    if prayers.is_empty() || prayers.len() > 7 {
        return Err("Expected one to seven daily event times".into());
    }
    let mut entries = Vec::with_capacity(prayers.len());
    for prayer in prayers {
        if !matches!(prayer.name.as_str(), "Fajr" | "Dhuhr" | "Asr" | "Maghrib" | "Isha" | "Sunrise" | "Qiyaam") {
            return Err("Unknown prayer name".into());
        }
        let (h, m) = prayer.time.split_once(':').ok_or("Invalid prayer time")?;
        let h: u32 = h.parse().map_err(|_| "Invalid prayer hour")?;
        let m: u32 = m.parse().map_err(|_| "Invalid prayer minute")?;
        if h > 23 || m > 59 {
            return Err("Invalid prayer time".into());
        }
        entries.push(Prayer { name: prayer.name, seconds: h * 3600 + m * 60 });
    }
    entries.sort_by_key(|p| p.seconds);
    *state.0.lock().map_err(|_| "Tray schedule lock unavailable")? = Schedule {
        timezone: timezone.parse::<Tz>().ok(),
        prayers: entries,
    };
    Ok(())
}

// Effects: formats the countdown with whole minutes, never showing
// 60 minutes when less than an hour remains, or 0 minutes below a minute.
fn remaining_text(seconds: u32) -> String {
    if seconds < 60 {
        return "a few seconds".into();
    }
    let hours = seconds / 3600;
    let minutes = seconds % 3600 / 60;
    let minute_label = if minutes == 1 { "minute" } else { "minutes" };
    if hours == 0 {
        format!("{minutes} {minute_label}")
    } else {
        let hour_label = if hours == 1 { "hour" } else { "hours" };
        format!("{hours} {hour_label} and {minutes} {minute_label}")
    }
}

fn time_text(seconds: u32) -> String {
    let hour = seconds / 3600;
    let minute = seconds % 3600 / 60;
    let display_hour = if hour % 12 == 0 { 12 } else { hour % 12 };
    let period = if hour < 12 { "AM" } else { "PM" };
    format!("{display_hour:02}:{minute:02} {period}")
}

// Uses the existing UI's recurring daily wall-clock schedule. Tomorrow's
// first prayer is selected after today's last prayer.
fn tooltip_at(prayers: &[Prayer], now: u32) -> String {
    if let Some(next) = prayers.iter().filter(|p| !matches!(p.name.as_str(), "Sunrise" | "Qiyaam")).find(|p| p.seconds > now).or_else(|| prayers.iter().find(|p| !matches!(p.name.as_str(), "Sunrise" | "Qiyaam"))) {
        let remaining = if next.seconds > now {
            next.seconds - now
        } else {
            86400 - now + next.seconds
        };
        format!("Next is {} at {} after {}", next.name, time_text(next.seconds), remaining_text(remaining))
    } else {
        "Athan - Loading prayer times...".into()
    }
}

// Shared placeholder schedule lookup. Used by runtime::prayer_at.
pub fn sample_prayer_seconds(app: &AppHandle, name: &str) -> Option<u32> {
    let state = app.try_state::<TraySchedule>()?;
    let schedule = state.0.lock().ok()?;
    schedule.prayers.iter().find(|p| p.name == name).map(|p| p.seconds)
}

// Effects: starts a native background worker. Only writes to the tray
// when its displayed text changes, not on every one-second tick.
pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let mut previous = String::new();
        loop {
            let text = {
                let state = app.state::<TraySchedule>();
                let schedule = match state.0.lock() {
                    Ok(schedule) => schedule,
                    Err(_) => break,
                };
                let now = if let Some(context) = crate::runtime::override_context(&app) {
                    context.utc().with_timezone(&context.location.timezone.parse::<Tz>().expect("validated simulated timezone")).num_seconds_from_midnight()
                } else { match schedule.timezone {
                    Some(tz) => Utc::now().with_timezone(&tz).num_seconds_from_midnight(),
                    None => Local::now().num_seconds_from_midnight(),
                }};
                tooltip_at(&schedule.prayers, now)
            };
            if text != previous {
                let Some(tray) = app.tray_by_id("athan-tray") else { break; };
                if tray.set_tooltip(Some(text.as_str())).is_ok() {
                    previous = text;
                }
            }
            thread::sleep(Duration::from_secs(1));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn countdown_boundaries() {
        assert_eq!(remaining_text(59), "a few seconds");
        assert_eq!(remaining_text(60), "1 minute");
        assert_eq!(remaining_text(3599), "59 minutes");
        assert_eq!(remaining_text(3600), "1 hour and 0 minutes");
        assert_eq!(remaining_text(3660), "1 hour and 1 minute");
        assert_eq!(remaining_text(9300), "2 hours and 35 minutes");
    }

    #[test]
    fn time_and_midnight_rollover() {
        assert_eq!(time_text(0), "12:00 AM");
        assert_eq!(time_text(43200), "12:00 PM");
        assert_eq!(time_text(18 * 3600 + 15 * 60), "06:15 PM");
        let prayers = vec![Prayer { name: "Fajr".into(), seconds: 6 * 3600 + 24 * 60 }];
        assert_eq!(tooltip_at(&prayers, 23 * 3600), "Next is Fajr at 06:24 AM after 7 hours and 24 minutes");
        assert_eq!(tooltip_at(&prayers, 6 * 3600 + 23 * 60 + 59), "Next is Fajr at 06:24 AM after a few seconds");
    }
}
