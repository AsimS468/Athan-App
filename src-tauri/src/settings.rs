use std::{
    fs::{self, File},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    sync::{Mutex, atomic::{AtomicU8, Ordering}},
};
use tauri::{AppHandle, Manager};

const DEFAULT_VOLUME: u8 = 50;
static SETTINGS_LOCK: Mutex<()> = Mutex::new(());
// 255 = not loaded. Disk remains authoritative on first access.
static VOLUME_CACHE: AtomicU8 = AtomicU8::new(255);

#[derive(serde::Serialize, serde::Deserialize)]
struct VolumeSettings {
    volume: u8,
}

// Effects: resolves the per-user settings file, independent of the installation folder.
fn volume_path(app: &AppHandle) -> Result<PathBuf, String> {
    let root = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(if cfg!(debug_assertions) { root.join("dev").join("volume.json") } else { root.join("volume.json") })
}

// Requires: the settings lock is held; volume is between 0 and 100.
// Effects: reads the saved volume, or returns None if it has never been saved.
fn read_volume(path: &Path) -> Result<Option<u8>, String> {
    match fs::read(path) {
        Ok(bytes) => {
            let settings: VolumeSettings = serde_json::from_slice(&bytes)
                .map_err(|e| format!("Invalid volume settings: {e}"))?;
            if settings.volume > 100 {
                return Err("Saved volume must be between 0 and 100".into());
            }
            Ok(Some(settings.volume))
        }
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

// Requires: the settings lock is held; volume is between 0 and 100.
// Modifies: volume.json in the user's application configuration directory.
// Effects: writes a complete temporary file, then replaces the old settings file.
fn write_volume(path: &Path, volume: u8) -> Result<(), String> {
    let parent = path.parent().ok_or("Missing settings directory")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let bytes = serde_json::to_vec_pretty(&VolumeSettings { volume })
        .map_err(|e| e.to_string())?;
    let temporary = path.with_extension("json.tmp");
    let result = (|| -> std::io::Result<()> {
        let mut file = File::create(&temporary)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temporary, path)?;
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&temporary);
        return Err(e.to_string());
    }
    Ok(())
}

// Effects: retrieves the persisted volume. If this is the first launch after
// the update, migrates the old React volume, or uses 50% when none exists.
#[tauri::command]
pub fn get_volume(app: AppHandle, previous_volume: Option<u8>) -> Result<u8, String> {
    let _guard = SETTINGS_LOCK.lock().map_err(|_| "Settings lock unavailable")?;
    let path = volume_path(&app)?;
    if let Some(volume) = read_volume(&path)? {
        VOLUME_CACHE.store(volume, Ordering::Release);
        return Ok(volume);
    }
    let volume = previous_volume.filter(|v| *v <= 100).unwrap_or(DEFAULT_VOLUME);
    write_volume(&path, volume)?;
    VOLUME_CACHE.store(volume, Ordering::Release);
    Ok(volume)
}

// Requires: volume is an integer from 0 to 100.
// Modifies: the persisted volume setting, including when the volume is zero.
// Effects: returns only after the new setting has been written to disk.
#[tauri::command]
pub fn set_volume(app: AppHandle, volume: u8) -> Result<(), String> {
    if volume > 100 {
        return Err("Volume must be between 0 and 100".into());
    }
    let _guard = SETTINGS_LOCK.lock().map_err(|_| "Settings lock unavailable")?;
    write_volume(&volume_path(&app)?, volume)?;
    VOLUME_CACHE.store(volume, Ordering::Release);
    Ok(())
}

// Effects: supplies the saved volume to future native prayer/audio scheduling.
// A value of 0.0 means muted, while 1.0 means full volume.
#[allow(dead_code)]
pub fn playback_gain(app: &AppHandle) -> Result<f32, String> {
    let cached = VOLUME_CACHE.load(Ordering::Acquire);
    if cached <= 100 { return Ok(cached as f32 / 100.0); }
    let _guard = SETTINGS_LOCK.lock().map_err(|_| "Settings lock unavailable")?;
    let volume = read_volume(&volume_path(app)?)?.unwrap_or(DEFAULT_VOLUME);
    VOLUME_CACHE.store(volume, Ordering::Release);
    Ok(volume as f32 / 100.0)
}
