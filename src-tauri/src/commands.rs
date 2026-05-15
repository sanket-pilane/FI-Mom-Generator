use crate::audio::capture::{start_capture, stop_capture, AudioCapture};
use cpal::traits::{DeviceTrait, HostTrait};
use serde::Serialize;
use std::sync::{atomic::Ordering, Arc, Mutex};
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

#[tauri::command]
pub async fn set_mic_muted(muted: bool, state: tauri::State<'_, AppState>) -> Result<(), String> {
    state
        .capture
        .lock()
        .unwrap()
        .mic_muted
        .store(muted, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
pub async fn set_system_muted(
    muted: bool,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    state
        .capture
        .lock()
        .unwrap()
        .system_muted
        .store(muted, Ordering::Relaxed);
    Ok(())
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
    let microphone_name = default_input.as_ref().and_then(|device| device.name().ok());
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
        microphone_note: if cfg!(target_os = "windows") {
            "On Windows, enable Settings > Privacy & security > Microphone > Let desktop apps access your microphone.".to_string()
        } else if cfg!(target_os = "macos") {
            "On macOS, enable System Preferences > Security & Privacy > Privacy > Microphone.".to_string()
        } else {
            "Ensure microphone access is enabled in your system settings.".to_string()
        },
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
    // 1. Registry check (most reliable — covers Evergreen installs managed by EdgeUpdate)
    if webview2_registry_present() {
        // The app is already running which proves WebView2 is present.
        // Return a descriptive path so the UI shows something useful.
        return Some(std::path::PathBuf::from(
            "Installed (Evergreen via EdgeUpdate)",
        ));
    }

    // 2. Filesystem scan — modern installs use a versioned subdirectory under Application\
    for base in webview2_application_dirs() {
        // Direct path (older fixed-version installs)
        let direct = base.join("msedgewebview2.exe");
        if direct.exists() {
            return Some(direct);
        }
        // Versioned subdirectory (standard Evergreen install layout)
        if let Ok(entries) = std::fs::read_dir(&base) {
            for entry in entries.flatten() {
                let candidate = entry.path().join("msedgewebview2.exe");
                if candidate.exists() {
                    return Some(candidate);
                }
            }
        }
    }

    None
}

#[cfg(target_os = "windows")]
fn webview2_registry_present() -> bool {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    // Three registry locations Microsoft uses for WebView2 Evergreen installs
    let keys = [
        r"HKCU\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
        r"HKLM\SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
        r"HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
    ];

    keys.iter().any(|key| {
        std::process::Command::new("reg")
            .args(["query", key, "/v", "pv"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false)
    })
}

#[tauri::command]
pub async fn complete_ai_chat(
    request_id: String,
    answer: Option<String>,
    error: Option<String>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let pending = app.state::<crate::meeting_server::PendingAiChat>();
    let sender = {
        let mut map = pending.0.lock().map_err(|e| e.to_string())?;
        map.remove(&request_id)
    };

    let Some(sender) = sender else {
        return Err(format!("No pending AI chat request with id {request_id}"));
    };

    let payload = match (answer, error) {
        (Some(text), _) => Ok(text),
        (None, Some(err)) => Err(err),
        _ => Err("Empty AI chat completion".to_string()),
    };

    sender.send(payload).map_err(|_| "AI chat receiver dropped".to_string())?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn webview2_application_dirs() -> Vec<std::path::PathBuf> {
    ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"]
        .iter()
        .filter_map(|var| std::env::var_os(var))
        .map(|p| {
            std::path::PathBuf::from(p)
                .join("Microsoft")
                .join("EdgeWebView")
                .join("Application")
        })
        .collect()
}

#[cfg(not(target_os = "windows"))]
fn webview2_runtime_path() -> Option<std::path::PathBuf> {
    None
}
