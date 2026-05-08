use crate::audio::capture::{start_capture, stop_capture, AudioCapture};
use cpal::traits::{DeviceTrait, HostTrait};
use serde::Serialize;
use std::sync::{Arc, Mutex};
use tauri::Manager;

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

#[derive(Serialize)]
pub struct RuntimeDiagnostics {
    pub webview2_found: bool,
    pub webview2_path: Option<String>,
    pub microphone_found: bool,
    pub microphone_name: Option<String>,
    pub output_device_count: usize,
    pub output_devices: Vec<String>,
    pub microphone_note: String,
}

#[tauri::command]
pub fn get_runtime_diagnostics() -> RuntimeDiagnostics {
    let host = cpal::default_host();
    let default_input = host.default_input_device();
    let microphone_name = default_input
        .as_ref()
        .and_then(|device| device.name().ok());
    let output_devices = host
        .output_devices()
        .map(|devices| {
            devices
                .filter_map(|device| device.name().ok())
                .collect::<Vec<String>>()
        })
        .unwrap_or_default();

    RuntimeDiagnostics {
        webview2_found: webview2_runtime_path().is_some(),
        webview2_path: webview2_runtime_path().map(|path| path.to_string_lossy().to_string()),
        microphone_found: default_input.is_some(),
        microphone_name,
        output_device_count: output_devices.len(),
        output_devices,
        microphone_note: "On Windows, enable Settings > Privacy & security > Microphone > Let desktop apps access your microphone.".to_string(),
    }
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

#[tauri::command]
pub async fn load_transcript(app: tauri::AppHandle) -> Result<String, String> {
    use tauri_plugin_dialog::DialogExt;

    let file_path = app
        .dialog()
        .file()
        .add_filter("Text file", &["txt"])
        .blocking_pick_file();

    match file_path {
        Some(path) => {
            let path = path
                .as_path()
                .ok_or_else(|| "Only local file paths are supported".to_string())?;
            std::fs::read_to_string(path).map_err(|e| e.to_string())
        }
        None => Err("Open cancelled".to_string()),
    }
}

#[tauri::command]
pub async fn save_meeting_file(
    file_name: String,
    content: String,
    app: tauri::AppHandle,
) -> Result<String, String> {
    let app_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let meetings_dir = app_dir.join("meetings");
    std::fs::create_dir_all(&meetings_dir).map_err(|e| e.to_string())?;

    let safe_name = sanitize_file_name(&file_name);
    let mut path = meetings_dir.join(if safe_name.is_empty() {
        "meeting.txt".to_string()
    } else {
        safe_name
    });

    if path.extension().is_none() {
        path.set_extension("txt");
    }

    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn save_export_file(
    file_name: String,
    content_base64: String,
    app: tauri::AppHandle,
) -> Result<String, String> {
    use base64::{engine::general_purpose, Engine as _};
    use tauri_plugin_dialog::DialogExt;

    let file_path = app
        .dialog()
        .file()
        .set_file_name(&file_name)
        .blocking_save_file();

    match file_path {
        Some(path) => {
            let path = path
                .as_path()
                .ok_or_else(|| "Only local file paths are supported".to_string())?;
            let bytes = general_purpose::STANDARD
                .decode(content_base64)
                .map_err(|e| e.to_string())?;
            std::fs::write(path, bytes).map_err(|e| e.to_string())?;
            Ok(path.to_string_lossy().to_string())
        }
        None => Err("Save cancelled".to_string()),
    }
}

fn sanitize_file_name(file_name: &str) -> String {
    file_name
        .chars()
        .map(|ch| match ch {
            'a'..='z' | 'A'..='Z' | '0'..='9' | '-' | '_' | '.' => ch,
            _ => '_',
        })
        .collect::<String>()
        .trim_matches('_')
        .to_string()
}

#[cfg(target_os = "windows")]
fn webview2_runtime_path() -> Option<std::path::PathBuf> {
    webview2_candidate_paths()
        .into_iter()
        .find(|path| path.exists())
}

#[cfg(not(target_os = "windows"))]
fn webview2_runtime_path() -> Option<std::path::PathBuf> {
    None
}

#[cfg(target_os = "windows")]
fn webview2_candidate_paths() -> Vec<std::path::PathBuf> {
    let mut paths = Vec::new();

    if let Some(program_files_x86) = std::env::var_os("ProgramFiles(x86)") {
        paths.push(
            std::path::PathBuf::from(program_files_x86)
                .join("Microsoft")
                .join("EdgeWebView")
                .join("Application")
                .join("msedgewebview2.exe"),
        );
    }

    if let Some(program_files) = std::env::var_os("ProgramFiles") {
        paths.push(
            std::path::PathBuf::from(program_files)
                .join("Microsoft")
                .join("EdgeWebView")
                .join("Application")
                .join("msedgewebview2.exe"),
        );
    }

    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        paths.push(
            std::path::PathBuf::from(local_app_data)
                .join("Microsoft")
                .join("EdgeWebView")
                .join("Application")
                .join("msedgewebview2.exe"),
        );
    }

    paths
}
