//! Single native audio player shared by previews and scheduled Athans.
use rodio::{Decoder, OutputStream, OutputStreamBuilder, Sink};
use serde::Serialize;
use std::{fs::File, sync::{mpsc, Mutex}, thread, time::Duration};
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
    id: String,
    scheduled: bool,
}

// Effects: validates the recording ID, opens the default output device and
// starts playback using the volume saved by settings.rs.
fn open(app: &AppHandle, id: String, scheduled: bool) -> Result<Active, String> {
    let path = crate::audio::recording_path(app, &id)?;
    let source = Decoder::try_from(File::open(path).map_err(|e| e.to_string())?)
        .map_err(|e| format!("Cannot decode audio: {e}. MP3 is recommended."))?;
    let gain = crate::settings::playback_gain(app)?;
    let stream = OutputStreamBuilder::open_default_stream().map_err(|e| e.to_string())?;
    let sink = Sink::connect_new(stream.mixer());
    sink.set_volume(gain);
    sink.append(source);
    Ok(Active { sink, _stream: stream, id, scheduled })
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
