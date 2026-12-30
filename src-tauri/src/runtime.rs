//! Normal application clock and location interface. Keep this after removing dev.
use chrono::{DateTime, Utc};
#[cfg(athan_dev)]
use chrono::NaiveDate;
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
// Prayer calculator and scheduler use this instead of Utc::now().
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

// Shared dated prayer provider: same engine for Dev jumps, tray, UI and scheduler.
pub fn events(context: &Context, options: &crate::prayer::Options) -> Result<Vec<crate::prayer::Event>, String> {
    let tz: Tz = context.location.timezone.parse().map_err(|_| "Invalid time zone")?;
    let date = context.utc().with_timezone(&tz).date_naive();
    let lat: f64 = context.location.latitude.trim().parse().map_err(|_| "Choose a valid latitude")?;
    let lon: f64 = context.location.longitude.trim().parse().map_err(|_| "Choose a valid longitude")?;
    crate::prayer::nearby(date, lat, lon, tz, options)
}
#[cfg(athan_dev)]
pub fn prayer_at(app: &AppHandle, context: &Context, date: NaiveDate, prayer: &str) -> Result<DateTime<Utc>, String> {
    let options = crate::scheduler::calculation_options(app).ok_or("Prayer settings not loaded yet")?;
    let events = events(context, &options)?;
    // Prefer the actual local calendar date, including late-night Qiyaam/Isha.
    let event = events.iter().find(|e| e.local_date == date && e.name == prayer)
        .ok_or("This prayer or reminder has no time on the selected date")?;
    DateTime::from_timestamp_millis(event.timestamp_ms).ok_or("Invalid prayer timestamp".into())
}
