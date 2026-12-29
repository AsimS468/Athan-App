//! Normal application clock and location interface. Keep this after removing dev.
use chrono::{DateTime, NaiveDate, NaiveTime, TimeZone, Utc};
use chrono_tz::Tz;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Location {
    pub city: String,
    pub country: String,
    pub latitude: String,
    pub longitude: String,
    pub timezone: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Context {
    pub simulated: bool,
    pub now_ms: i64,
    pub location: Location,
    // Changes when the clock is explicitly changed, not on ordinary ticks.
    pub revision: u64,
}

// Effects: returns the active application clock/location, without modifying the OS.
// Future prayer calculator and scheduler should use this instead of Utc::now().
pub fn effective_context(app: &AppHandle, normal: Location) -> Context {
    if let Some(context) = override_context(app) { return context; }
    Context { simulated: false, now_ms: Utc::now().timestamp_millis(), location: normal, revision: 0 }
}

pub fn override_context(app: &AppHandle) -> Option<Context> {
    #[cfg(athan_dev)]
    { crate::dev::snapshot(app) }
    #[cfg(not(athan_dev))]
    { let _ = app; None }
}

impl Context {
    pub fn utc(&self) -> DateTime<Utc> {
        DateTime::from_timestamp_millis(self.now_ms).expect("valid runtime timestamp")
    }
}

// Shared dated prayer lookup. The current implementation uses sample HH:MM
// values. Replace this function's body with the real calculator later, using
// the passed location and date. Dev's jump code will not need to change.
pub fn prayer_at(app: &AppHandle, context: &Context, date: NaiveDate, prayer: &str) -> Result<DateTime<Utc>, String> {
    let tz: Tz = context.location.timezone.parse().map_err(|_| "Invalid time zone")?;
    let seconds = crate::tray_countdown::sample_prayer_seconds(app, prayer).ok_or("Prayer schedule is not available yet")?;
    let time = NaiveTime::from_num_seconds_from_midnight_opt(seconds, 0).ok_or("Invalid prayer time")?;
    tz.from_local_datetime(&date.and_time(time)).single().map(|dt| dt.with_timezone(&Utc))
        .ok_or_else(|| "Prayer time is ambiguous or nonexistent in this time zone".into())
}
