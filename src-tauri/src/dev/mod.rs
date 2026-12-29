pub mod reset;
// Optional native developer extension. All test state is process-local.
use crate::runtime::{Context, Location};
use chrono::{DateTime, Duration as ChronoDuration, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};
use chrono_tz::Tz;
use serde::Serialize;
use std::{sync::Mutex, time::Instant};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent};

const LABEL: &str = "athan-dev";

struct SimClock {
    anchor: DateTime<Utc>,
    started: Instant,
    location: Location,
    revision: u64,
}
impl SimClock {
    fn context(&self) -> Context {
        let elapsed = ChronoDuration::from_std(self.started.elapsed()).unwrap_or_else(|_| ChronoDuration::zero());
        let now = self.anchor.checked_add_signed(elapsed).unwrap_or(self.anchor);
        Context { simulated: true, now_ms: now.timestamp_millis(), location: self.location.clone(), revision: self.revision }
    }
}
#[derive(Default)]
struct Session {
    open: bool,
    normal: Option<Location>,
    clock: Option<SimClock>,
    revision: u64,
}
#[derive(Default)]
pub struct DevState(Mutex<Session>);

pub fn setup(app: &AppHandle) { app.manage(DevState::default()); }

// Effects: retrieves the simulated clock, only when the dev window is open and enabled.
pub fn snapshot(app: &AppHandle) -> Option<Context> {
    let state = app.try_state::<DevState>()?;
    let session = state.0.lock().ok()?;
    session.clock.as_ref().map(SimClock::context)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DevStatus {
    enabled: bool,
    now_ms: i64,
    location: Location,
    revision: u64,
}
fn status(session: &Session) -> Result<DevStatus, String> {
    if let Some(clock) = &session.clock {
        let c = clock.context();
        return Ok(DevStatus { enabled: true, now_ms: c.now_ms, location: c.location, revision: c.revision });
    }
    Ok(DevStatus { enabled: false, now_ms: Utc::now().timestamp_millis(), location: session.normal.clone().ok_or("Open the developer window first")?, revision: session.revision })
}

fn validate_location(location: &Location) -> Result<Tz, String> {
    let lat: f64 = location.latitude.trim().parse().map_err(|_| "Enter a valid latitude")?;
    let lon: f64 = location.longitude.trim().parse().map_err(|_| "Enter a valid longitude")?;
    if !lat.is_finite() || !(-90.0..=90.0).contains(&lat) || !lon.is_finite() || !(-180.0..=180.0).contains(&lon) {
        return Err("Latitude must be -90 to 90, longitude -180 to 180".into());
    }
    location.timezone.parse::<Tz>().map_err(|_| "Enter an IANA time zone (e.g. America/Toronto)".into())
}
fn resolve_local(tz: Tz, local: NaiveDateTime) -> Result<DateTime<Utc>, String> {
    tz.from_local_datetime(&local).single().map(|dt| dt.with_timezone(&Utc))
        .ok_or_else(|| "This local time is ambiguous or does not exist due to daylight saving. Choose another time.".into())
}
fn install_clock(session: &mut Session, anchor: DateTime<Utc>, location: Location) {
    session.revision = session.revision.wrapping_add(1).max(1);
    session.clock = Some(SimClock { anchor, started: Instant::now(), location, revision: session.revision });
}
fn require_dev(window: &WebviewWindow, session: &Session) -> Result<(), String> {
    if window.label() != LABEL || !session.open { return Err("Developer window is not open".into()); }
    Ok(())
}

// Effects: opens a separate non-modal window. Async avoids Windows WebView2 deadlocks.
#[tauri::command]
pub async fn dev_open(app: AppHandle, location: Location) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.unminimize();
        window.show().map_err(|e| e.to_string())?;
        return window.set_focus().map_err(|e| e.to_string());
    }
    {
        let state = app.state::<DevState>();
        let mut session = state.0.lock().map_err(|_| "Developer state unavailable")?;
        if session.open { return Ok(()); }
        session.open = true;
        session.normal = Some(location);
        session.clock = None;
    }
    let result = WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::App("index.html".into()))
        .title("Athan | Developer Tools")
        .inner_size(570.0, 650.0).min_inner_size(440.0, 450.0)
        .resizable(true).center().build();
    if let Err(error) = result {
        if let Ok(mut session) = app.state::<DevState>().0.lock() { session.open = false; session.clock = None; }
        return Err(error.to_string());
    }
    Ok(())
}

// Effects: main window reads override state; never changes it.
#[tauri::command]
pub fn dev_context(app: AppHandle) -> Option<Context> { snapshot(&app) }

#[tauri::command]
pub fn dev_status(app: AppHandle, window: WebviewWindow) -> Result<DevStatus, String> {
    let state = app.state::<DevState>();
    let session = state.0.lock().map_err(|_| "Developer state unavailable")?;
    require_dev(&window, &session)?;
    status(&session)
}

// Effects: enables or updates simulation using a chosen local date and time.
#[tauri::command]
pub fn dev_set(app: AppHandle, window: WebviewWindow, location: Location, date: String, time: String) -> Result<DevStatus, String> {
    let tz = validate_location(&location)?;
    let date = NaiveDate::parse_from_str(&date, "%Y-%m-%d").map_err(|_| "Invalid date")?;
    let time = NaiveTime::parse_from_str(&time, "%H:%M:%S").or_else(|_| NaiveTime::parse_from_str(&time, "%H:%M")).map_err(|_| "Invalid time")?;
    let utc = resolve_local(tz, date.and_time(time))?;
    let state = app.state::<DevState>();
    let mut session = state.0.lock().map_err(|_| "Developer state unavailable")?;
    require_dev(&window, &session)?;
    install_clock(&mut session, utc, location);
    status(&session)
}

#[tauri::command]
pub fn dev_disable(app: AppHandle, window: WebviewWindow) -> Result<DevStatus, String> {
    let state = app.state::<DevState>();
    let mut session = state.0.lock().map_err(|_| "Developer state unavailable")?;
    require_dev(&window, &session)?;
    session.clock = None;
    status(&session)
}

// Effects: jumps to five seconds before the chosen prayer on the simulated date.
// Uses the shared runtime prayer provider, so future calculation code stays outside dev.
#[tauri::command]
pub fn dev_jump(app: AppHandle, window: WebviewWindow, prayer: String) -> Result<DevStatus, String> {
    let state = app.state::<DevState>();
    // Take a snapshot before accessing any other application state; avoid nested locks.
    let context = {
        let session = state.0.lock().map_err(|_| "Developer state unavailable")?;
        require_dev(&window, &session)?;
        session.clock.as_ref().ok_or("Enable Dev Mode first")?.context()
    };
    let tz = validate_location(&context.location)?;
    let date = context.utc().with_timezone(&tz).date_naive();
    let target = crate::runtime::prayer_at(&app, &context, date, &prayer)?;
    let mut session = state.0.lock().map_err(|_| "Developer state unavailable")?;
    require_dev(&window, &session)?;
    if session.clock.as_ref().map(|c| c.revision) != Some(context.revision) { return Err("Clock changed; try again".into()); }
    install_clock(&mut session, target - ChronoDuration::seconds(5), context.location);
    status(&session)
}
// Effects: closing the dev window always disables the simulation natively.
pub fn window_event(window: &Window, event: &WindowEvent) {
    if window.label() != LABEL { return; }
    if matches!(event, WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed) {
        if let Some(state) = window.app_handle().try_state::<DevState>() {
            if let Ok(mut session) = state.0.lock() {
                session.clock = None;
                session.open = false;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_dst_gap_and_fold() {
        let tz: Tz = "America/Toronto".parse().unwrap();
        for value in ["2026-03-08 02:30:00", "2026-11-01 01:30:00"] {
            assert!(resolve_local(tz, value.parse().unwrap()).is_err());
        }
    }
    #[test]
    fn subtract_five_seconds_crosses_midnight() {
        let utc = resolve_local(chrono_tz::UTC, "2026-12-29 00:00:00".parse().unwrap()).unwrap();
        assert_eq!((utc - ChronoDuration::seconds(5)).format("%F %T").to_string(), "2026-12-28 23:59:55");
    }
}
