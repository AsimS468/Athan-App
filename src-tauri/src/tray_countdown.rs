//! Native tray uses the same dated timetable as the scheduler. No wall-clock repetition.
use std::{thread, time::Duration};
use tauri::{AppHandle, Manager};
// Retain the marker managed by the existing desktop setup; no placeholder data.
#[derive(Default)]
pub struct TraySchedule;
fn remaining_text(seconds: u64) -> String {
    if seconds < 60 { return "a few seconds".into(); }
    let h=seconds/3600; let m=seconds%3600/60;
    let minute=if m==1 {"minute"} else {"minutes"};
    if h==0 {format!("{m} {minute}")} else {format!("{h} {} and {m} {minute}",if h==1 {"hour"} else {"hours"})}
}
fn tooltip(app: &AppHandle) -> String {
    match crate::scheduler::schedule_snapshot(app) {
        Ok(s) => {
            if let Some(e)=s.events.iter().find(|e| e.timestamp_ms>s.now_ms && !matches!(e.name,"Sunrise"|"Qiyaam")) {
                // time is already formatted in the prayer location, not the OS zone.
                let time=chrono::NaiveTime::parse_from_str(&e.time,"%H:%M").map(|t|t.format("%I:%M %p").to_string()).unwrap_or_else(|_|e.time.clone());
                return format!("Next is {} at {} after {}{}",e.name,time,remaining_text(((e.timestamp_ms-s.now_ms)/1000) as u64),if e.estimated {" (estimated)"} else {""});
            }
            "Athan - No upcoming prayer time".into()
        },
        Err(_) => "Athan - Prayer times unavailable".into(),
    }
}
pub fn start(app: AppHandle) {
    thread::spawn(move || {
        let mut previous=String::new();
        loop {
            let text=tooltip(&app);
            if text!=previous {
                let Some(tray)=app.tray_by_id("athan-tray") else {break;};
                if tray.set_tooltip(Some(text.as_str())).is_ok(){previous=text;}
            }
            thread::sleep(Duration::from_secs(1));
        }
    });
}
