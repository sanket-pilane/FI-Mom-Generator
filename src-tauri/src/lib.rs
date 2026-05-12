pub mod audio;
pub mod commands;
pub mod detection;
pub mod meeting_server;

use audio::capture::AudioCapture;
use commands::AppState;
use std::sync::{Arc, Mutex};
use tauri::Manager;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    log::info!("run() called - setting up Tauri builder");

    tauri::Builder::default()
        .setup(|app| {
            log::info!("Tauri setup started");

            if let Ok(dir) = app.path().app_data_dir() {
                log::info!("App data dir: {:?}", dir);
            }

            log::info!("Starting meeting detector...");
            let handle = app.handle().clone();
            crate::detection::meeting_detector::start_detection_loop(handle);
            log::info!("Meeting detector started");

            app.manage(meeting_server::PendingAiChat::default());

            let server_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                meeting_server::start_server(server_handle).await;
            });

            Ok(())
        })
        .manage(AppState {
            capture: Arc::new(Mutex::new(AudioCapture::new())),
        })
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            commands::start_audio_capture,
            commands::stop_audio_capture,
            commands::set_mic_muted,
            commands::set_system_muted,
            commands::get_meeting_status,
            commands::get_runtime_diagnostics,
            commands::save_transcript,
            commands::load_transcript,
            commands::save_meeting_file,
            commands::save_export_file,
            commands::complete_ai_chat,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
