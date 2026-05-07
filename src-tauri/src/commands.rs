use crate::audio::capture::{start_capture, stop_capture, AudioCapture};
use std::sync::{Arc, Mutex};

pub struct AppState {
    pub capture: Arc<Mutex<AudioCapture>>,
}

#[tauri::command]
pub async fn start_audio_capture(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    start_capture(app, state.capture.clone()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn stop_audio_capture(state: tauri::State<'_, AppState>) -> Result<(), String> {
    stop_capture(state.capture.clone()).map_err(|e| e.to_string())
}

use crate::detection::meeting_detector::MeetingInfo;

#[tauri::command]
pub fn get_meeting_status() -> Option<MeetingInfo> {
    crate::detection::meeting_detector::get_current_meeting()
}

#[tauri::command]
pub async fn save_transcript(content: String, app: tauri::AppHandle) -> Result<String, String> {
    use tauri_plugin_dialog::DialogExt;

    let file_path = app
        .dialog()
        .file()
        .set_file_name("transcript.txt")
        .add_filter("Text file", &["txt"])
        .blocking_save_file();

    match file_path {
        Some(path) => {
            let mut path = path
                .as_path()
                .ok_or_else(|| "Only local file paths are supported".to_string())?
                .to_path_buf();

            if path.extension().is_none() {
                path.set_extension("txt");
            }

            std::fs::write(&path, content).map_err(|e| e.to_string())?;
            Ok(path.to_string_lossy().to_string())
        }
        None => Err("Save cancelled".to_string()),
    }
}
