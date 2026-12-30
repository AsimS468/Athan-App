//! Read-only monthly timetable. Uses the same daily prayer calculator as alerts.
use chrono::{Datelike, Duration, NaiveDate};
use chrono_tz::Tz;
use serde::Serialize;
use crate::prayer::{self, Event, Options};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarDay {
    pub date: String,
    pub day: u32,
    pub events: Vec<Event>,
    pub error: Option<String>,
}

// Effects: returns events by actual local civil date. Neighbouring prayer days
// are included because Qiyaam or Isha can cross midnight. Never changes the
// runtime clock, schedules audio, or modifies user preferences.
pub fn calculate(year: i32, month: u32, lat: f64, lon: f64, tz: Tz, options: &Options) -> Result<Vec<CalendarDay>, String> {
    if !(1900..=2100).contains(&year) { return Err("Supported calendar years: 1900–2100".into()); }
    let first = NaiveDate::from_ymd_opt(year, month, 1).ok_or("Invalid calendar month")?;
    let end = (if month == 12 { NaiveDate::from_ymd_opt(year + 1, 1, 1) } else { NaiveDate::from_ymd_opt(year, month + 1, 1) }).ok_or("Invalid calendar month")?;
    let count = (end - first).num_days();
    let mut days: Vec<CalendarDay> = (0..count).map(|i| {
        let date = first + Duration::days(i);
        CalendarDay { date: date.format("%Y-%m-%d").to_string(), day: date.day(), events: Vec::new(), error: None }
    }).collect();
    let mut successful = 0;
    for i in -2..count + 2 {
        let date = first + Duration::days(i);
        match prayer::daily(date, lat, lon, tz, options) {
            Ok(events) => {
                if (0..count).contains(&i) { successful += 1; }
                for event in events {
                    let index = (event.local_date - first).num_days();
                    if (0..count).contains(&index) { days[index as usize].events.push(event); }
                }
            }
            Err(error) => if (0..count).contains(&i) { days[i as usize].error = Some(error); },
        }
    }
    if successful == 0 { return Err(days.first().and_then(|d| d.error.clone()).unwrap_or_else(|| "No prayer times available for this month".into())); }
    for day in &mut days {
        day.events.sort_by_key(|e| e.timestamp_ms);
        day.events.dedup_by(|a,b| a.name == b.name && a.timestamp_ms == b.timestamp_ms);
    }
    Ok(days)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    fn options() -> Options { Options { method: "ISNA (North America)".into(), madhab: "Standard".into(), high_latitude: "Middle of the night".into(), fajr_angle: 15., isha_angle: 15., offsets: HashMap::new() } }
    #[test]
    fn leap_year_and_month_boundaries() {
        let tz = "America/Toronto".parse().unwrap();
        let o = options();
        for (year, month, count) in [(2024,2,29),(2026,2,28),(2026,12,31),(2026,4,30)] {
            let days = calculate(year, month, 43.589, -79.644, tz, &o).unwrap();
            assert_eq!(days.len(),count);
            for d in &days { assert!(d.events.iter().all(|e| e.local_date.format("%Y-%m-%d").to_string() == d.date)); }
        }
    }
    #[test]
    fn uses_same_events_as_home_on_dst_transition() {
        let o = options(); let tz = "America/Toronto".parse().unwrap();
        let days = calculate(2026,3,43.589,-79.644,tz,&o).unwrap();
        for day in [7,8,9] {
            let date = NaiveDate::from_ymd_opt(2026,3,day).unwrap();
            let actual = prayer::nearby(date,43.589,-79.644,tz,&o).unwrap();
            let expected: Vec<_> = actual.iter().filter(|e| e.local_date == date).map(|e| (e.name,e.timestamp_ms)).collect();
            let monthly: Vec<_> = days[(day-1) as usize].events.iter().map(|e| (e.name,e.timestamp_ms)).collect();
            assert_eq!(monthly,expected);
        }
    }
    #[test]
    fn invalid_month_rejected() { assert!(calculate(2026,13,0.,0.,"UTC".parse().unwrap(),&options()).is_err()); }
}
