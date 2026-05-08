pub mod audio;
pub mod commands;
pub mod detection;

use audio::capture::AudioCapture;
use commands::AppState;
use std::sync::{Arc, Mutex};

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let handle = app.handle().clone();
            crate::detection::meeting_detector::start_detection_loop(handle);
            Ok(())
        })
        .manage(AppState {
            capture: Arc::new(Mutex::new(AudioCapture::new())),
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            commands::start_audio_capture,
            commands::stop_audio_capture,
            commands::get_meeting_status,
            commands::save_transcript,
            commands::load_transcript,
            commands::save_meeting_file,
            commands::save_export_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
