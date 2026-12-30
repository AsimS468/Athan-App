//! Offline prayer-time calculation. UTC instants are authoritative; civil dates
//! are selected in the configured IANA zone. Solar approximation: USNO
//! https://aa.usno.navy.mil/faq/sun_approx . Independent implementation.
use chrono::{DateTime, Datelike, Duration, NaiveDate, Utc};
use chrono_tz::Tz;
use serde::{Deserialize, Serialize};
use std::{sync::Mutex, collections::HashMap};

pub const NAMES: [&str; 7] = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha", "Qiyaam"];
#[derive(Clone, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Options {
    pub method: String,
    pub madhab: String,
    pub high_latitude: String,
    pub fajr_angle: f64,
    pub isha_angle: f64,
    pub offsets: HashMap<String, i32>,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub name: &'static str,
    #[serde(serialize_with = "date_text")]
    pub date: NaiveDate, // nominal prayer day (Qiyaam associated with following Fajr)
    pub timestamp_ms: i64,
    #[serde(serialize_with = "date_text")]
    pub local_date: NaiveDate,
    pub time: String,
    pub estimated: bool,
}
fn date_text<S: serde::Serializer>(value: &NaiveDate, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.serialize_str(&value.format("%Y-%m-%d").to_string())
}
#[derive(Clone, Copy)]
struct Preset { fajr: f64, isha: f64, fixed: bool, offsets: [i32; 6], ceil: bool }
fn preset(o: &Options) -> Result<Preset, String> {
    let (fajr, isha, fixed, offsets, ceil) = match o.method.as_str() {
        "ISNA (North America)" => (15., 15., false, [0,0,1,0,0,0], false),
        "Muslim World League" => (18.,17.,false,[0,0,1,0,0,0],false),
        "Umm al-Qura" => (18.5,0.,true,[0,0,0,0,0,0],false),
        "Egyptian General Authority" => (19.5,17.5,false,[0,0,1,0,0,0],false),
        "University of Islamic Sciences, Karachi" => (18.,18.,false,[0,0,1,0,0,0],false),
        "Dubai" => (18.2,18.2,false,[0,-3,3,3,3,0],false),
        "Kuwait" => (18.,17.5,false,[0,0,0,0,0,0],false),
        "Singapore" => (20.,18.,false,[0,0,1,0,0,0],true),
        "Custom" => (o.fajr_angle,o.isha_angle,false,[0,0,1,0,0,0],false),
        _ => return Err("Unknown calculation method".into()),
    };
    if !(fajr > 0. && fajr <= 30.) || (!fixed && !(isha > 0. && isha <= 30.)) { return Err("Twilight angles must be greater than 0 and at most 30 degrees".into()); }
    if !matches!(o.madhab.as_str(), "Standard" | "Hanafi") { return Err("Unknown juristic method".into()); }
    if !matches!(o.high_latitude.as_str(), "Middle of the night" | "One seventh of the night" | "Twilight angle") { return Err("Unknown high-latitude rule".into()); }
    if o.offsets.values().any(|v| !(-60..=60).contains(v)) { return Err("Offsets must be between -60 and 60 minutes".into()); }
    Ok(Preset { fajr, isha, fixed, offsets, ceil })
}
fn sin(x: f64) -> f64 { x.to_radians().sin() }
fn cos(x: f64) -> f64 { x.to_radians().cos() }
// Returns declination in degrees, equation of time in minutes, for UTC epoch seconds.
fn solar(utc: f64) -> (f64, f64) {
    let d = utc / 86400. + 2440587.5 - 2451545.;
    let g = (357.529 + 0.98560028*d).rem_euclid(360.);
    let q = (280.459 + 0.98564736*d).rem_euclid(360.);
    let l = (q + 1.915*sin(g) + 0.020*sin(2.*g)).rem_euclid(360.);
    let e = 23.439 - 0.00000036*d;
    let ra = (cos(e)*sin(l)).atan2(cos(l)).to_degrees().rem_euclid(360.);
    ((sin(e)*sin(l)).asin().to_degrees(), ((q-ra+180.).rem_euclid(360.)-180.)*4.)
}
fn instant(sec: f64) -> Option<DateTime<Utc>> {
    if !sec.is_finite() { return None; }
    DateTime::from_timestamp(sec.round() as i64, 0)
}
// Compute the solar transit whose civil date matches the requested date. UTC
// midnight is an anchor, not an assumption about local time or UTC offset.
fn solar_day(date: NaiveDate, lon: f64, tz: Tz) -> Option<(f64,f64)> {
    let anchor = date.and_hms_opt(0,0,0)?.and_utc().timestamp() as f64;
    let mut candidates = Vec::new();
    for shift in -1..=1 {
        let mean = anchor + shift as f64*86400. + 43200. - lon*240.;
        let mut transit = mean;
        for _ in 0..5 { transit = mean - solar(transit).1*60.; }
        if instant(transit)?.with_timezone(&tz).date_naive() == date {
            let local = instant(transit)?.with_timezone(&tz).naive_local();
            let distance = (local-date.and_hms_opt(12,0,0)?).num_seconds().abs();
            candidates.push((distance,mean,transit));
        }
    }
    candidates.sort_by_key(|p| p.0);
    candidates.first().map(|p|(p.1,p.2))
}
// Solve for the hour angle at the event itself, refining declination and EoT.
fn event(mean: f64, noon: f64, lat: f64, morning: bool, altitude: impl Fn(f64)->Option<f64>) -> Option<f64> {
    let mut t = noon + if morning {-21600.} else {21600.};
    for _ in 0..7 {
        let (dec, eq) = solar(t);
        let h = altitude(dec)?;
        let den = cos(lat)*cos(dec);
        if den.abs()<1e-12 { return None; }
        let v = (sin(h)-sin(lat)*sin(dec))/den;
        if !(-1.0..=1.0).contains(&v) { return None; }
        let delta = v.acos().to_degrees()*240.;
        t = mean - eq*60. + if morning {-delta} else {delta};
    }
    Some(t)
}
#[derive(Clone, Copy)]
struct Raw { noon: f64, rise: f64, set: f64, fajr: Option<f64>, isha: Option<f64>, asr: f64, estimated: bool }
fn raw(date: NaiveDate, lat: f64, lon: f64, tz: Tz, p: Preset, factor: f64) -> Option<Raw> {
    let (mean,noon) = solar_day(date,lon,tz)?;
    let compute = |latitude: f64, estimated| -> Option<Raw> {
        let rise = event(mean,noon,latitude,true,|_|Some(-0.833))?;
        let set = event(mean,noon,latitude,false,|_|Some(-0.833))?;
        let asr = event(mean,noon,latitude,false,|dec| {
            let diff = (latitude-dec).abs();
            if diff>=90. { return None; }
            Some((1./(factor+diff.to_radians().tan())).atan().to_degrees())
        })?;
        if !(rise<noon && noon<asr && asr<set) { return None; }
        Some(Raw { noon,rise,set,asr,estimated,
            fajr:event(mean,noon,latitude,true,|_|Some(-p.fajr)),
            isha:if p.fixed {None} else {event(mean,noon,latitude,false,|_|Some(-p.isha))} })
    };
    compute(lat,false).or_else(||compute(lat.signum()*48.5,true))
}
fn fraction(rule: &str, angle: f64) -> f64 { match rule { "One seventh of the night" => 1./7., "Twilight angle" => angle/60., _=>0.5 } }
fn ramadan_evening(date: NaiveDate) -> bool {
    // Saudi civil Ramadan month starts from the bundled ICU-derived date pairs.
    // An Islamic day starts at sunset before the civil calendar date of its fast.
    let Some(tomorrow)=date.succ_opt() else {return false;};
    const MONTHS: &str = include_str!("ramadan-dates.txt");
    let d=tomorrow.format("%Y-%m-%d").to_string();
    MONTHS.lines().any(|line| line.split_once(' ').is_some_and(|(a,b)| a<=d.as_str() && d.as_str()<b))
}
fn adjusted(sec: f64, minutes: i32, ceil: bool) -> f64 {
    let m=sec/60. + minutes as f64;
    (if ceil {m.ceil()} else {m.round()})*60.
}
fn user_offset(o: &Options, name: &str) -> i32 {
    o.offsets.get(&if name=="Qiyaam" {"qiyam".to_string()} else {name.to_ascii_lowercase()}).copied().unwrap_or(0)
}
fn make_event(date: NaiveDate, tz: Tz, name: &'static str, sec: f64, estimated: bool) -> Option<Event> {
    let utc=instant(sec)?; let local=utc.with_timezone(&tz);
    Some(Event {name,date,timestamp_ms:utc.timestamp_millis(),local_date:local.date_naive(),time:local.format("%H:%M").to_string(),estimated})
}
// Compute both twilight events for the SAME night. With a half-night rule,
// two unavailable twilight angles can meet at the midpoint. Use the explicit
// one-seventh fallback in that case so Fajr and Isha remain distinct.
fn night_pair(prev: Raw, next: Raw, prev_date: NaiveDate, p: Preset, o: &Options) -> Option<((f64,bool),(f64,bool))> {
    let length=next.rise-prev.set;
    if length<=0. || length>=86400. {return None;}
    let bounds=|rule:&str| {
        let dawn=next.rise-fraction(rule,p.fajr)*length;
        let dusk=prev.set+fraction(rule,if p.fixed {18.} else {p.isha})*length;
        let f=next.fajr.filter(|v|*v>=dawn && *v<next.rise);
        let i=prev.isha.filter(|v|*v<=dusk && *v>prev.set);
        (f.unwrap_or(dawn), i.unwrap_or(dusk), f.is_none(), i.is_none())
    };
    let (mut f,mut i,mut fe,mut ie)=bounds(&o.high_latitude);
    if p.fixed {
        // Umm al-Qura: use the adjusted sunset + 90/120 minutes. If it
        // would extend into dawn in a very short night, use an estimate.
        i=adjusted(prev.set,p.offsets[4]+user_offset(o,"Maghrib"),p.ceil)
            + if ramadan_evening(prev_date) {7200.} else {5400.};
        ie=false;
    }
    if f-i<120. {
        let (nf,ni,_,_)=bounds("One seventh of the night");
        f=nf;i=ni;fe=true;ie=true;
    }
    let estimated=prev.estimated||next.estimated;
    let f=adjusted(f,p.offsets[0]+user_offset(o,"Fajr"),p.ceil);
    let i=adjusted(i,p.offsets[5]+user_offset(o,"Isha"),p.ceil);
    if !(prev.set<i && i<f && f<next.rise) {return None;}
    Some(((i,estimated||ie),(f,estimated||fe)))
}
// Requires: coordinates are finite and valid, and the method is supported.
// Effects: computes a dated timetable; polar surrogate and high-latitude caps
// are flagged as estimates. Qiyaam uses previous physical/surrogate sunset
// and today's final Fajr; never use today's sunset with today's Fajr.
pub fn daily(date: NaiveDate, lat:f64, lon:f64, tz:Tz, o:&Options) -> Result<Vec<Event>,String> {
    if !lat.is_finite() || !lon.is_finite() || lat.abs()>90. || lon.abs()>180. { return Err("Invalid coordinates".into()); }
    // The USNO approximation is intended for dates near the modern era.
    if !(1900..=2100).contains(&date.year()) {return Err("Supported prayer dates: 1900–2100".into());}
    let p=preset(o)?;
    let n=if o.madhab=="Hanafi" {2.} else {1.};
    let before=date.pred_opt().and_then(|d|raw(d,lat,lon,tz,p,n));
    let after=date.succ_opt().and_then(|d|raw(d,lat,lon,tz,p,n));
    let today=raw(date,lat,lon,tz,p,n).ok_or("No valid solar day in this time zone")?;
    let mut out=Vec::new();
    let mut add=|name,sec,estimated| {if let Some(e)=make_event(date,tz,name,sec,estimated){out.push(e);}};
    // If a neighbouring civil day was skipped (date-line change), do not
    // invent a night. Other physical times remain available.
    if let Some(prev)=before {
        if let Some((_,(fajr,estimated)))=date.pred_opt().and_then(|d|night_pair(prev,today,d,p,o)) {
            add("Fajr",fajr,estimated);
            let q=adjusted(fajr-(fajr-prev.set)/3.,user_offset(o,"Qiyaam"),false);
            if q>prev.set && q<fajr {add("Qiyaam",q,estimated);}
        }
    }
    for (i,name,sec) in [(1,"Sunrise",today.rise),(2,"Dhuhr",today.noon),(3,"Asr",today.asr),(4,"Maghrib",today.set)] {
        add(name,adjusted(sec,p.offsets[i]+user_offset(o,name),p.ceil),today.estimated);
    }
    if let Some(next)=after {
        if let Some(((isha,estimated),_))=night_pair(today,next,date,p,o) {
            add("Isha",isha,estimated);
        }
    }
    // Manual adjustments can create impossible prayer ordering. Fail closed
    // instead of firing contradictory alerts. Compare the six solar events.
    let times: Vec<_>=NAMES[..6].iter().filter_map(|n|out.iter().find(|e|e.name==*n).map(|e|e.timestamp_ms)).collect();
    if times.windows(2).any(|w|w[0]>=w[1]) {return Err("Prayer offsets cause overlapping or out-of-order times".into());}
    Ok(out)
}
#[derive(Clone, PartialEq)]
struct Key {date:NaiveDate,lat:f64,lon:f64,tz:Tz,options:Options}
static CACHE: Mutex<Option<(Key,Vec<Event>)>> = Mutex::new(None);
// Cache adjacent dates across native workers. Includes tomorrow's real Fajr and previous
// day's Isha and catches events that fall across a local midnight.
pub fn nearby(date:NaiveDate,lat:f64,lon:f64,tz:Tz,options:&Options)->Result<Vec<Event>,String> {
    let key=Key{date,lat,lon,tz,options:options.clone()};
    {
        if let Ok(cache)=CACHE.lock() { if let Some((k,events))=cache.as_ref() { if k==&key {return Ok(events.clone());} } }
        let mut events=Vec::new();
        for delta in -2..=2 {
            let Some(d)=date.checked_add_signed(Duration::days(delta)) else {continue;};
            match daily(d,lat,lon,tz,options) {
                Ok(mut v)=>events.append(&mut v),
                Err(e) if delta==0=>return Err(e),
                Err(_)=>{},
            }
        }
        events.sort_by_key(|e|e.timestamp_ms);
        if let Ok(mut cache)=CACHE.lock() { *cache=Some((key,events.clone())); }
        Ok(events)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn options()->Options {Options{method:"ISNA (North America)".into(),madhab:"Standard".into(),high_latitude:"Middle of the night".into(),fajr_angle:15.,isha_angle:15.,offsets:HashMap::new()}}
    fn date(s:&str)->NaiveDate {s.parse().unwrap()}
    fn get<'a>(v:&'a [Event],name:&str)->&'a Event {v.iter().find(|e|e.name==name).unwrap()}
    #[test] fn hanafi_later_and_other_prayers_unchanged(){let mut o=options();let tz="America/Toronto".parse().unwrap();let d=date("2026-12-29");let a=daily(d,43.589,-79.644,tz,&o).unwrap();o.madhab="Hanafi".into();let b=daily(d,43.589,-79.644,tz,&o).unwrap();assert!(get(&b,"Asr").timestamp_ms>get(&a,"Asr").timestamp_ms);for n in ["Fajr","Sunrise","Dhuhr","Maghrib","Isha","Qiyaam"]{assert_eq!(get(&a,n).timestamp_ms,get(&b,n).timestamp_ms);}}
    #[test] fn dst_changes_wall_time_not_solar_motion(){let o=options();let tz="America/Toronto".parse().unwrap();let a=daily(date("2026-03-07"),43.589,-79.644,tz,&o).unwrap();let b=daily(date("2026-03-08"),43.589,-79.644,tz,&o).unwrap();assert!(get(&a,"Dhuhr").time.starts_with("12:"));assert!(get(&b,"Dhuhr").time.starts_with("13:"));assert!((get(&b,"Dhuhr").timestamp_ms-get(&a,"Dhuhr").timestamp_ms-86400000).abs()<120000);}
    #[test] fn all_methods_worldwide(){let mut o=options();for method in ["ISNA (North America)","Muslim World League","Umm al-Qura","Egyptian General Authority","University of Islamic Sciences, Karachi","Dubai","Kuwait","Singapore","Custom"]{o.method=method.into();for (lat,lon,zone) in [(21.42,39.82,"Asia/Riyadh"),(35.68,139.69,"Asia/Tokyo"),(-33.86,151.21,"Australia/Sydney"),(27.72,85.32,"Asia/Kathmandu"),(69.65,18.96,"Europe/Oslo"),(1.87,-157.4,"Pacific/Kiritimati")]{let v=daily(date("2026-06-21"),lat,lon,zone.parse().unwrap(),&o).unwrap();assert_eq!(v.len(),7,"{method} {zone}");}}}
    #[test] fn ramadan_fixed_interval(){let mut o=options();o.method="Umm al-Qura".into();let tz="Asia/Riyadh".parse().unwrap();for (d,min) in [("2026-02-25",120),("2026-12-29",90)]{let v=daily(date(d),21.42,39.82,tz,&o).unwrap();assert_eq!((get(&v,"Isha").timestamp_ms-get(&v,"Maghrib").timestamp_ms)/60000,min);}}
    #[test] fn qiyaam_previous_sunset(){let o=options();let tz="Asia/Riyadh".parse().unwrap();let d=date("2026-12-29");let p=preset(&o).unwrap();let prev=raw(d.pred_opt().unwrap(),21.42,39.82,tz,p,1.).unwrap();let v=daily(d,21.42,39.82,tz,&o).unwrap();let f=get(&v,"Fajr").timestamp_ms as f64/1000.;let q=get(&v,"Qiyaam").timestamp_ms as f64/1000.;assert!((q-(f-(f-prev.set)/3.)).abs()<=30.);}
    #[test] fn winter_reference_mississauga() {
        let o=options(); let tz="America/Toronto".parse().unwrap();
        let v=daily(date("2026-12-29"),43.589,-79.644,tz,&o).unwrap();
        for (name, time) in [("Fajr","06:25"),("Sunrise","07:51"),("Dhuhr","12:22"),("Asr","14:32"),("Maghrib","16:50"),("Isha","18:16"),("Qiyaam","01:53")] {
            assert_eq!(get(&v,name).time,time,"{name}");
        }
    }
    #[test] fn high_latitude_twilight_is_ordered_and_flagged() {
        let o=options(); let tz="Europe/Oslo".parse().unwrap();
        let d=date("2026-06-21");
        let a=daily(d,65.0,18.96,tz,&o).unwrap();
        let b=daily(d.succ_opt().unwrap(),65.0,18.96,tz,&o).unwrap();
        assert!(get(&a,"Isha").estimated);
        assert!(get(&a,"Isha").timestamp_ms<get(&b,"Fajr").timestamp_ms);
        let polar=daily(d,69.65,18.96,tz,&o).unwrap();
        assert!(polar.iter().all(|e|e.estimated));
    }

}
