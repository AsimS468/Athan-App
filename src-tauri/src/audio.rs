use std::{
    fs::{self, OpenOptions},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use tauri::{
    ipc::{InvokeBody, Request, Response},
    AppHandle, Manager,
};

const MAX_AUDIO_BYTES: u64 = 50 * 1024 * 1024;
// This bundled reminder is deliberately not part of the editable recording library.
pub(crate) const REMINDER_RECORDING_ID: &str = "bundled/othersounds/digital_clock_triple_beep.mp3";

const CATEGORIES: [&str; 4] = ["fajr", "otherprayers", "dua", "bismillah"];

#[derive(serde::Serialize)]
pub struct Recording {
    id: String,
    name: String,
    filename: String,
    category: String,
    source: String,
}

fn error_message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

// Effects: returns the audio library root. During development, use the
// actual project folder; installed releases use bundled resources.
fn bundled_root(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(debug_assertions)]
    {
        let _ = app;
        Ok(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("sounds"))
    }
    #[cfg(not(debug_assertions))]
    {
        app.path()
            .resolve("sounds", tauri::path::BaseDirectory::Resource)
            .map_err(error_message)
    }
}

// Effects: returns a writable, per-user library for installed applications.
pub(crate) fn custom_root(app: &AppHandle) -> Result<PathBuf, String> {
    let root = app.path().app_data_dir().map_err(error_message)?;
    Ok(if cfg!(debug_assertions) { root.join("dev").join("sounds") } else { root.join("sounds") })
}

fn supported_audio(filename: &str) -> bool {
    matches!(
        Path::new(filename)
            .extension()
            .and_then(|value| value.to_str())
            .map(str::to_ascii_lowercase)
            .as_deref(),
        Some("mp3" | "wav" | "ogg" | "oga" | "opus" | "m4a" | "m4b" | "aac" | "flac" | "wma" | "asf" | "aif" | "aiff" | "aifc" | "alac" | "caf" | "mka" | "mp2" | "mp1" | "amr" | "ac3" | "eac3" | "au" | "ape" | "wv" | "tta" | "mpc" | "spx" | "m4r" | "webm" | "mp4")
    )
}

// Requires: a single, portable filename, never an absolute or relative path.
fn valid_filename(filename: &str) -> bool {
    if filename.is_empty()
        || filename.len() > 220
        || filename.starts_with('.')
        || (filename.ends_with(' ') || filename.ends_with('.'))
        || filename.chars().any(|c| c.is_control() || "\\/:*?\"<>|".contains(c))
        || !supported_audio(filename)
    {
        return false;
    }
    // Windows reserved device names cannot be used as ordinary files.
    let stem = filename.split('.').next().unwrap_or("").trim().to_ascii_uppercase();
    if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") {
        return false;
    }
    !(stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT"))
        && stem.as_bytes()[3].is_ascii_digit())
}

fn scan_root(root: &Path, source: &str, result: &mut Vec<Recording>) -> Result<(), String> {
    for category in CATEGORIES {
        let directory = root.join(category);
        let entries = match fs::read_dir(&directory) {
            Ok(entries) => entries,
            Err(error) if error.kind() == ErrorKind::NotFound => continue,
            Err(error) => return Err(format!("Cannot read {}: {error}", directory.display())),
        };
        for entry in entries {
            let entry = entry.map_err(error_message)?;
            // Do not expose symlinks or directories as audio files.
            if !entry.file_type().map_err(error_message)?.is_file() {
                continue;
            }
            let Ok(filename) = entry.file_name().into_string() else { continue };
            if !valid_filename(&filename) || entry.metadata().map_err(error_message)?.len() == 0 {
                continue;
            }
            let name = Path::new(&filename).file_stem().and_then(|s| s.to_str())
                .unwrap_or(&filename).to_owned();
            result.push(Recording {
                id: format!("{source}/{category}/{filename}"),
                name,
                filename,
                category: category.to_owned(),
                source: source.to_owned(),
            });
        }
    }
    Ok(())
}

// Effects: reads the existing folders and returns stable recording IDs.
#[tauri::command]
pub fn list_recordings(app: AppHandle) -> Result<Vec<Recording>, String> {
    let mut recordings = Vec::new();
    let bundled = bundled_root(&app)?;
    if !bundled.is_dir() {
        return Err(format!("Sounds folder not found: {}", bundled.display()));
    }
    scan_root(&bundled, "bundled", &mut recordings)?;
    scan_root(&custom_root(&app)?, "custom", &mut recordings)?;
    recordings.sort_by(|a, b| a.category.cmp(&b.category)
        .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        .then_with(|| a.id.cmp(&b.id)));
    Ok(recordings)
}

fn header<'a>(request: &'a Request<'_>, name: &str) -> Result<&'a str, String> {
    request.headers().get(name).and_then(|value| value.to_str().ok())
        .ok_or_else(|| format!("Missing or invalid header: {name}"))
}

// Decode the UTF-8 filename encoded as hex by React. This avoids non-ASCII headers.
fn decode_filename(value: &str) -> Result<String, String> {
    if value.len() > 440 || value.len() % 2 != 0 || !value.is_ascii() {
        return Err("Invalid filename encoding".into());
    }
    let bytes = (0..value.len()).step_by(2)
        .map(|i| u8::from_str_radix(&value[i..i + 2], 16))
        .collect::<Result<Vec<_>, _>>().map_err(error_message)?;
    String::from_utf8(bytes).map_err(error_message)
}

// Effects: copies an audio file to the chosen Fajr or regular prayer folder.
// Modifies: the audio directory only. Existing files are never overwritten.
// Requires: a supported filename, non-empty binary audio payload, and valid category.
#[tauri::command]
pub fn import_athan(app: AppHandle, request: Request<'_>) -> Result<String, String> {
    let category = header(&request, "x-athan-category")?;
    if !matches!(category, "fajr" | "otherprayers") {
        return Err("Invalid Athan category".into());
    }
    let filename = decode_filename(header(&request, "x-athan-filename")?)?;
    if !valid_filename(&filename) {
        return Err("Unsupported audio extension or invalid filename".into());
    }
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected binary audio data".into());
    };
    if bytes.is_empty() || bytes.len() as u64 > MAX_AUDIO_BYTES {
        return Err("Audio must be non-empty and no larger than 50 MB".into());
    }

    // In npm run tauri dev, copy to src-tauri/sounds as requested.
    // A release installer may put resources in Program Files, so write to AppData instead.
    let (root, source) = if cfg!(debug_assertions) {
        (bundled_root(&app)?, "bundled")
    } else {
        (custom_root(&app)?, "custom")
    };
    let folder = root.join(category);
    fs::create_dir_all(&folder).map_err(error_message)?;
    let original = Path::new(&filename);
    let stem = original.file_stem().and_then(|s| s.to_str()).ok_or("Invalid filename")?;
    let extension = original.extension().and_then(|s| s.to_str()).ok_or("Invalid extension")?;

    for number in 0..10_000 {
        let candidate = if number == 0 { filename.clone() }
            else { format!("{stem} ({number}).{extension}") };
        if !valid_filename(&candidate) {
            return Err("Filename is too long to create a duplicate; rename the source file".into());
        }
        let destination = folder.join(&candidate);
        // Atomic create_new prevents accidental overwriting even if two imports race.
        match OpenOptions::new().write(true).create_new(true).open(&destination) {
            Ok(mut file) => {
                if let Err(error) = file.write_all(bytes) {
                    drop(file);
                    let _ = fs::remove_file(&destination);
                    return Err(error_message(error));
                }
                return Ok(format!("{source}/{category}/{candidate}"));
            }
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error_message(error)),
        }
    }
    Err("Too many files with the same name".into())
}

// Effects: resolve and validate a library ID for both native playback and IPC.
pub(crate) fn recording_path(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    let mut parts = id.splitn(3, '/');
    let source = parts.next().ok_or("Invalid recording ID")?;
    let category = parts.next().ok_or("Invalid recording ID")?;
    let filename = parts.next().ok_or("Invalid recording ID")?;
    // Permit exactly the fixed bundled reminder, never custom othersounds files.
    if (!CATEGORIES.contains(&category) && id != REMINDER_RECORDING_ID)
        || !valid_filename(filename)
    {
        return Err("Invalid recording ID".into());
    }
    let root = match source {
        "bundled" => bundled_root(app)?,
        "custom" => custom_root(app)?,
        _ => return Err("Invalid recording source".into()),
    };
    let path = root.join(category).join(filename);
    let metadata = fs::symlink_metadata(&path).map_err(error_message)?;
    if !metadata.is_file() || metadata.len() == 0 || metadata.len() > MAX_AUDIO_BYTES {
        return Err("Recording is missing, empty, or larger than 50 MB".into());
    }
    Ok(path)
}

// Effects: selects the existing bundled devotional clip, preferring MP3.
// These are fixed recordings, not user-editable Athan selections.
pub(crate) fn devotional_recording(app: &AppHandle, category: &str) -> Result<String, String> {
    let stem = match category {
        "dua" => "dua",
        "bismillah" => "Bismillah",
        _ => return Err("Invalid devotional recording category".into()),
    };
    for extension in ["mp3", "wma", "wav", "ogg", "m4a", "flac", "aac", "opus"] {
        let id = format!("bundled/{category}/{stem}.{extension}");
        if recording_path(app, &id).is_ok() { return Ok(id); }
    }
    Err(format!("Missing bundled {category} recording: sounds/{category}/{stem}.mp3 (or WMA)"))
}

// Retain the previous IPC command for compatibility.
#[tauri::command]
pub fn read_recording(app: AppHandle, id: String) -> Result<Response, String> {
    let path = recording_path(&app, &id)?;
    let bytes = fs::read(path).map_err(error_message)?;
    Ok(Response::new(bytes))
}
