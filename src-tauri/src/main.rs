#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use simplelog::*;
use std::fs::File;

fn main() {
    // Setup log file on Desktop so we can always find it
    let log_path = dirs::desktop_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("C:/Users/Public"))
        .join("mom-ai-debug.log");

    CombinedLogger::init(vec![WriteLogger::new(
        LevelFilter::Debug,
        Config::default(),
        File::create(&log_path)
            .unwrap_or_else(|_| File::create("C:/Users/Public/mom-ai-debug.log").unwrap()),
    )])
    .ok();

    log::info!("=== MOM AI STARTING ===");
    log::info!("Version: {}", env!("CARGO_PKG_VERSION"));
    log::info!("Log file: {:?}", log_path);
    log_webview2_status();

    // Catch any panic and write to log before crash
    std::panic::set_hook(Box::new(|panic_info| {
        log::error!("PANIC: {}", panic_info);
        std::fs::write(
            "C:/Users/Public/mom-ai-panic.txt",
            format!("PANIC: {}", panic_info),
        )
        .ok();
    }));

    log::info!("Starting Tauri runtime...");

    match std::panic::catch_unwind(|| mom_ai_lib::run()) {
        Ok(_) => log::info!("App exited normally"),
        Err(e) => {
            log::error!("App crashed: {:?}", e);
        }
    }
}

#[cfg(target_os = "windows")]
fn log_webview2_status() {
    let candidates = webview2_candidate_paths();
    let found = candidates.iter().find(|path| path.exists());

    match found {
        Some(path) => log::info!("WebView2 runtime found: {:?}", path),
        None => {
            log::warn!("WebView2 runtime was not found in common install paths.");
            for path in candidates {
                log::debug!("Checked WebView2 path: {:?}", path);
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn log_webview2_status() {}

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
