//! Single native audio player shared by previews and scheduled Athans.
use rodio::{Decoder, OutputStream, OutputStreamBuilder, Sink};
use serde::Serialize;
use std::{fs::File, io::BufReader, path::{Path, PathBuf}, process::{Command, Stdio}, sync::{mpsc, Mutex}, thread, time::Duration};
use tauri::{AppHandle, Manager, State};

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackStatus {
    recording_id: Option<String>,
    playing: bool,
    scheduled: bool,
    error: Option<String>,
}

enum Action {
    Preview(String),
    Toggle(Option<String>),
    Scheduled(String),
    Stop,
}

pub struct PlayerState {
    sender: mpsc::Sender<Action>,
    status: Mutex<PlaybackStatus>,
}

struct Active {
    // Keep the stream alive until the sink has finished. Drop sink first.
    sink: Sink,
    _stream: OutputStream,
    // Keep converted audio until the player releases its file handle.
    _decoded: Option<tempfile::TempDir>,
    id: String,
    scheduled: bool,
}

// Effects: finds a trusted, application-bundled FFmpeg executable. No shell or
// filename-derived commands are used. Development and release use separate roots.
fn ffmpeg_path(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(debug_assertions)]
    let path = {
        let _ = app;
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tools/ffmpeg.exe")
    };
    #[cfg(not(debug_assertions))]
    let path = app.path().resolve("tools/ffmpeg.exe", tauri::path::BaseDirectory::Resource)
        .map_err(|e| e.to_string())?;
    if !path.is_file() {
        return Err(format!("FFmpeg is required for this audio format. Missing: {}", path.display()));
    }
    Ok(path)
}

// Effects: converts an unsupported recording to a temporary PCM WAV. The original
// file, library ID and user settings remain untouched. Limit fallback decoding
// to 30 minutes, far longer than a normal Athan, to bound disk use.
fn decode_fallback(app: &AppHandle, path: &Path) -> Result<(Decoder<BufReader<File>>, tempfile::TempDir), String> {
    let executable = ffmpeg_path(app)?;
    let directory = tempfile::tempdir().map_err(|e| e.to_string())?;
    let wav = directory.path().join("decoded.wav");
    let mut command = Command::new(executable);
    command.args(["-hide_banner", "-nostdin", "-loglevel", "error", "-xerror", "-protocol_whitelist", "file,pipe", "-i"])
        .arg(path)
        .args(["-map", "0:a:0", "-vn", "-sn", "-dn", "-t", "1801", "-c:a", "pcm_s16le", "-ar", "44100", "-ac", "2", "-f", "wav", "-y"])
        .arg(&wav)
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NO_WINDOW: don't flash a console when a prayer starts.
        command.creation_flags(0x08000000);
    }
    let output = command.output().map_err(|e| format!("Cannot launch FFmpeg: {e}"))?;
    if !output.status.success() {
        return Err(format!("FFmpeg could not decode this recording: {}", String::from_utf8_lossy(&output.stderr).trim()));
    }
    let file = File::open(&wav).map_err(|e| e.to_string())?;
    let length = file.metadata().map_err(|e| e.to_string())?.len();
    if length <= 78 || length > 1800 * 44100 * 2 * 2 + 4096 {
        return Err("Decoded audio is empty or exceeds the 30-minute fallback limit".into());
    }
    let source = Decoder::try_from(file).map_err(|e| format!("Cannot read decoded WAV: {e}"))?;
    Ok((source, directory))
}

// Effects: prefer native decoding for lightweight playback. Formats not handled
// by Rodio are decoded through FFmpeg; WMA/Opus and similar codecs take that path
// directly to avoid an unsupported decoder accepting a container but no audio.
fn open(app: &AppHandle, id: String, scheduled: bool) -> Result<Active, String> {
    let path = crate::audio::recording_path(app, &id)?;
    let extension = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
    let force_fallback = matches!(extension.as_str(), "wma" | "asf" | "opus" | "amr" | "ac3" | "eac3" | "au" | "ape" | "wv" | "tta" | "mpc" | "spx");
    let native = if force_fallback { None } else {
        let file = File::open(&path).map_err(|e| e.to_string())?;
        // Probe a sample without consuming it from the source used for playback.
        // Some containers can open successfully even when the decoder yields no audio.
        match Decoder::try_from(file) {
            Ok(mut probe) => {
                if probe.next().is_some() {
                    Decoder::try_from(File::open(&path).map_err(|e| e.to_string())?).ok()
                } else { None }
            }
            _ => None,
        }
    };
    let (source, decoded) = match native {
        Some(source) => (source, None),
        None => {
            let (source, directory) = decode_fallback(app, &path)?;
            (source, Some(directory))
        }
    };
    let gain = crate::settings::playback_gain(app)?;
    let stream = OutputStreamBuilder::open_default_stream().map_err(|e| e.to_string())?;
    let sink = Sink::connect_new(stream.mixer());
    sink.set_volume(gain);
    sink.append(source);
    Ok(Active { sink, _stream: stream, _decoded: decoded, id, scheduled })
}

fn toggle(active: &Active) {
    if active.sink.is_paused() { active.sink.play(); } else { active.sink.pause(); }
}

// Effects: owns native audio resources on one worker thread. A scheduled
// prayer replaces a preview; a manual preview cannot overlap another track.
fn worker(app: AppHandle, receiver: mpsc::Receiver<Action>) {
    let mut active: Option<Active> = None;
    let mut error = None;
    loop {
        if active.as_ref().is_some_and(|a| a.sink.empty()) { active = None; }
        match receiver.recv_timeout(Duration::from_millis(200)) {
            Ok(action) => {
                error = None;
                let next = match action {
                    Action::Stop => { active = None; None }
                    Action::Scheduled(id) => Some((id, true)),
                    Action::Preview(id) => {
                        if let Some(a) = active.as_ref().filter(|a| a.id == id) {
                            toggle(a); None
                        } else { Some((id, false)) }
                    }
                    Action::Toggle(id) => {
                        if let Some(a) = &active { toggle(a); None }
                        else { id.map(|id| (id, false)) }
                    }
                };
                if let Some((id, scheduled)) = next {
                    active = None;
                    match open(&app, id, scheduled) {
                        Ok(a) => active = Some(a),
                        Err(e) => { eprintln!("Athan audio: {e}"); error = Some(e); }
                    }
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
        if let Some(a) = &active {
            // Apply changes to the saved volume during playback too.
            if let Ok(gain) = crate::settings::playback_gain(&app) {
                if a.sink.volume() != gain { a.sink.set_volume(gain); }
            }
        }
        let status = PlaybackStatus {
            recording_id: active.as_ref().map(|a| a.id.clone()),
            playing: active.as_ref().is_some_and(|a| !a.sink.is_paused() && !a.sink.empty()),
            scheduled: active.as_ref().is_some_and(|a| a.scheduled),
            error: error.clone(),
        };
        if let Ok(mut value) = app.state::<PlayerState>().status.lock() { *value = status; }
    }
}

pub fn start(app: &AppHandle) {
    let (sender, receiver) = mpsc::channel();
    app.manage(PlayerState { sender, status: Mutex::new(PlaybackStatus::default()) });
    let app = app.clone();
    thread::spawn(move || worker(app, receiver));
}

pub fn play_scheduled(app: &AppHandle, id: String) -> Result<(), String> {
    app.state::<PlayerState>().sender.send(Action::Scheduled(id)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn preview_recording(state: State<'_, PlayerState>, id: String) -> Result<(), String> {
    state.sender.send(Action::Preview(id)).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn toggle_playback(state: State<'_, PlayerState>, id: Option<String>) -> Result<(), String> {
    state.sender.send(Action::Toggle(id)).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn stop_playback(state: State<'_, PlayerState>) -> Result<(), String> {
    state.sender.send(Action::Stop).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn playback_status(state: State<'_, PlayerState>) -> Result<PlaybackStatus, String> {
    state.status.lock().map(|s| s.clone()).map_err(|_| "Player state unavailable".into())
}
