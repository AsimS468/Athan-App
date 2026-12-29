//! Dev-only factory reset. Never walk outside Athan's audio-library roots.
use std::{collections::HashSet, fs, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager, WebviewWindow};

fn safe_metadata(path: &Path) -> Result<fs::Metadata, String> {
    let m = fs::symlink_metadata(path).map_err(|e| format!("{}: {e}", path.display()))?;
    #[cfg(windows)]
    let reparse = { use std::os::windows::fs::MetadataExt; m.file_attributes() & 0x400 != 0 };
    #[cfg(not(windows))]
    let reparse = false;
    if m.file_type().is_symlink() || reparse {
        return Err(format!("Reset refuses to follow a link or junction: {}", path.display()));
    }
    Ok(m)
}
// Collect first, delete second. Unexpected links or special files abort before deletion.
fn collect(root: &Path, at: &Path, keep: &HashSet<PathBuf>, files: &mut Vec<PathBuf>, dirs: &mut Vec<PathBuf>) -> Result<(), String> {
    if !safe_metadata(at)?.is_dir() { return Err(format!("Not a directory: {}", at.display())); }
    for entry in fs::read_dir(at).map_err(|e| e.to_string())? {
        let path = entry.map_err(|e| e.to_string())?.path();
        let relative = path.strip_prefix(root).map_err(|e| e.to_string())?;
        let meta = safe_metadata(&path)?;
        if meta.is_dir() {
            collect(root, &path, keep, files, dirs)?;
            if !keep.iter().any(|p| p.starts_with(relative)) { dirs.push(path); }
        } else if meta.is_file() {
            if !keep.contains(relative) { files.push(path); }
        } else { return Err(format!("Unexpected file type: {}", path.display())); }
    }
    Ok(())
}
fn baseline() -> Result<HashSet<PathBuf>, String> {
    let names: Vec<String> = serde_json::from_str(include_str!("../../original-sounds.json" )).map_err(|e| e.to_string())?;
    names.into_iter().map(|name| {
        Path::new(&name).strip_prefix("sounds").map(Path::to_path_buf).map_err(|e| e.to_string())
    }).collect()
}
fn reset_libraries(app: &AppHandle) -> Result<(), String> {
    let keep = baseline()?;
    let mut files = Vec::new(); let mut dirs = Vec::new();
    #[cfg(debug_assertions)]
    let bundled = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("sounds");
    #[cfg(not(debug_assertions))]
    let bundled = app.path().resolve("sounds", tauri::path::BaseDirectory::Resource).map_err(|e| e.to_string())?;
    // Never delete originals. Refuse a reset if a required original is missing.
    if !safe_metadata(&bundled)?.is_dir() { return Err("Missing original sound library".into()); }
    for relative in &keep {
        let parent = bundled.join(relative.parent().ok_or("Invalid original path")?);
        if !safe_metadata(&parent)?.is_dir() { return Err("Missing original sound directory".into()); }
        let file = bundled.join(relative);
        let meta = safe_metadata(&file)?;
        if !meta.is_file() || meta.len() == 0 { return Err(format!("Restore original recording: {}", file.display())); }
    }
    #[cfg(debug_assertions)]
    collect(&bundled, &bundled, &keep, &mut files, &mut dirs)?;
    let custom = crate::audio::custom_root(app)?;
    match fs::symlink_metadata(&custom) {
        Ok(_) => collect(&custom, &custom, &HashSet::new(), &mut files, &mut dirs)?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {},
        Err(e) => return Err(e.to_string()),
    }
    for path in files { safe_metadata(&path)?; fs::remove_file(&path).map_err(|e| format!("{}: {e}", path.display()))?; }
    for path in dirs { safe_metadata(&path)?; fs::remove_dir(&path).map_err(|e| format!("{}: {e}", path.display()))?; }
    Ok(())
}
// Called before native services start. If interrupted, repeat safely next launch.
pub fn apply_pending(app: &AppHandle) -> Result<(), String> {
    let marker = crate::onboarding::reset_pending(app)?;
    if !marker.is_file() { return Ok(()); }
    reset_libraries(app)?;
    crate::onboarding::clear_setup(app)?;
    fs::remove_file(marker).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn dev_factory_reset(app: AppHandle, window: WebviewWindow, confirmation: String) -> Result<(), String> {
    if window.label() != "athan-dev" || confirmation != "RESET" { return Err("Reset requires the Dev window and RESET confirmation".into()); }
    let marker = crate::onboarding::reset_pending(&app)?;
    fs::create_dir_all(marker.parent().ok_or("No config directory")?).map_err(|e| e.to_string())?;
    fs::write(marker, b"reset\n").map_err(|e| e.to_string())?;
    app.request_restart();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_baseline_has_fourteen_files() {
        let keep = baseline().unwrap();
        assert_eq!(keep.len(), 14);
        assert!(keep.contains(Path::new("fajr/Nasser Al-Qatami.mp3")));
        assert!(keep.contains(Path::new("othersounds/digital_clock_triple_beep.mp3")));
    }
    #[test]
    fn collects_only_nonbaseline_files_and_extra_directories() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        fs::create_dir_all(root.join("fajr")).unwrap();
        fs::create_dir_all(root.join("extra/nested")).unwrap();
        fs::write(root.join("fajr/Nasser Al-Qatami.mp3"), b"keep").unwrap();
        fs::write(root.join("fajr/Nasser Al-Qatami (1).mp3"), b"remove").unwrap();
        fs::write(root.join("extra/nested/custom.wma"), b"remove").unwrap();
        let keep = baseline().unwrap();
        let mut files = Vec::new(); let mut dirs = Vec::new();
        collect(root, root, &keep, &mut files, &mut dirs).unwrap();
        assert_eq!(files.len(), 2);
        assert!(!files.contains(&root.join("fajr/Nasser Al-Qatami.mp3")));
        assert_eq!(dirs, vec![root.join("extra/nested"), root.join("extra")]);
    }
}
