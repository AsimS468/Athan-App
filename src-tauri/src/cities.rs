//! Read-only, bounded offline city queries. No full city list in the WebView.
use rusqlite::{Connection, OpenFlags, Row, params, params_from_iter, types::Value};
use serde::Serialize;
use tauri::{AppHandle, Manager};

type City = (String, String, String, String, f64, f64, String, String);
const COLUMNS: &str = "city,region,country,code,lat,lon,zone,short";
fn open(app: &AppHandle) -> Result<Connection, String> {
    #[cfg(debug_assertions)]
    let path = { let _ = app; std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("data/cities.sqlite3") };
    #[cfg(not(debug_assertions))]
    let path = app.path().resolve("data/cities.sqlite3", tauri::path::BaseDirectory::Resource).map_err(|e| e.to_string())?;
    let db = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e| format!("{}: {e}", path.display()))?;
    db.execute_batch("PRAGMA query_only=ON; PRAGMA cache_size=-512; PRAGMA temp_store=MEMORY;").map_err(|e| e.to_string())?;
    Ok(db)
}
fn city(row: &Row<'_>) -> rusqlite::Result<City> {
    Ok((row.get(0)?,row.get(1)?,row.get(2)?,row.get(3)?,row.get(4)?,row.get(5)?,row.get(6)?,row.get(7)?))
}
#[tauri::command]
pub async fn city_metadata(app: AppHandle) -> Result<serde_json::Value,String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = open(&app)?;
        let json:String = db.query_row("SELECT json FROM meta LIMIT 1", [], |r|r.get(0)).map_err(|e|e.to_string())?;
        serde_json::from_str(&json).map_err(|e|e.to_string())
    }).await.map_err(|e|e.to_string())?
}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct SearchResult { rows: Vec<City>, more: bool }
#[tauri::command]
pub async fn search_cities(app: AppHandle, country: String, letter: String, terms: Vec<String>, offset: u32) -> Result<SearchResult,String> {
    tauri::async_runtime::spawn_blocking(move || {
        if country.len()>8 || letter.len()>4 || terms.len()>12 || terms.iter().any(|s|s.len()>128) { return Err("City query too long".into()); }
        let db=open(&app)?;
        let mut sql=format!("SELECT {COLUMNS} FROM cities WHERE 1=1");
        let mut values:Vec<Value>=Vec::new();
        if !country.is_empty() { sql.push_str(" AND code=?"); values.push(country.into()); }
        if !letter.is_empty() { sql.push_str(" AND letter=?"); values.push(letter.into()); }
        for term in terms { if !term.is_empty() { sql.push_str(" AND instr(search,?)>0"); values.push(term.into()); } }
        sql.push_str(" ORDER BY sort,id LIMIT 101 OFFSET ?"); values.push(i64::from(offset).into());
        let mut stmt=db.prepare(&sql).map_err(|e|e.to_string())?;
        let mut rows:Vec<City>=stmt.query_map(params_from_iter(values),city).map_err(|e|e.to_string())?.collect::<Result<_,_>>().map_err(|e|e.to_string())?;
        let more=rows.len()>100; rows.truncate(100); Ok(SearchResult{rows,more})
    }).await.map_err(|e|e.to_string())?
}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct Nearest { row: City, distance_km: f64 }
#[tauri::command]
pub async fn nearest_city(app: AppHandle, latitude: f64, longitude: f64) -> Result<Option<Nearest>,String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !latitude.is_finite() || !longitude.is_finite() || latitude.abs()>90. || longitude.abs()>180. { return Err("Invalid device coordinates".into()); }
        let db=open(&app)?;
        // The UI never suggests a city beyond 100 km. A ±1° latitude band
        // safely includes every point within that distance, even near a pole.
        let mut stmt=db.prepare(&format!("SELECT {COLUMNS} FROM cities WHERE lat BETWEEN ? AND ?")).map_err(|e|e.to_string())?;
        let mut rows=stmt.query(params![latitude-1.,latitude+1.]).map_err(|e|e.to_string())?;
        let mut best:Option<Nearest>=None;
        let (lat,lon)=(latitude.to_radians(),longitude.to_radians());
        while let Some(r)=rows.next().map_err(|e|e.to_string())? {
            let row=city(r).map_err(|e|e.to_string())?;
            let (phi,lambda)=(row.4.to_radians(),row.5.to_radians());
            let h=((phi-lat)/2.).sin().powi(2)+lat.cos()*phi.cos()*((lambda-lon)/2.).sin().powi(2);
            let distance_km=6371.*2.*h.clamp(0.,1.).sqrt().asin();
            if distance_km<=100. && best.as_ref().is_none_or(|b|distance_km<b.distance_km) { best=Some(Nearest{row,distance_km}); }
        }
        Ok(best)
    }).await.map_err(|e|e.to_string())?
}
