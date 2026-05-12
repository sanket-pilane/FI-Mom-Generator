#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use simplelog::*;
use std::fs::File;

fn main() {
    // Prefer AppData/Roaming/fi-mom/logs/ on Windows. Falls back to Desktop, then C:/Users/Public.
    // Each fallback layer wrapped — never panics on log setup failure.
    let log_path = resolve_log_path();

    let log_file = File::create(&log_path)
        .or_else(|_| File::create("C:/Users/Public/mom-ai-debug.log"));

    if let Ok(file) = log_file {
        CombinedLogger::init(vec![WriteLogger::new(
            LevelFilter::Debug,
            Config::default(),
            file,
        )])
        .ok();
    }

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

/// Resolves the log file path with a chain of fallbacks:
/// 1. `%APPDATA%\fi-mom\logs\mom-ai-debug.log` (preferred — standard Windows location)
/// 2. `Desktop\mom-ai-debug.log` (legacy location, easy to find)
/// 3. `C:/Users/Public/mom-ai-debug.log` (last-resort writeable path)
/// Never panics; `create_dir_all` errors fall through silently.
fn resolve_log_path() -> std::path::PathBuf {
    if let Some(data_dir) = dirs::data_dir() {
        let dir = data_dir.join("fi-mom").join("logs");
        if std::fs::create_dir_all(&dir).is_ok() {
            return dir.join("mom-ai-debug.log");
        }
    }

    if let Some(desktop) = dirs::desktop_dir() {
        return desktop.join("mom-ai-debug.log");
    }

    std::path::PathBuf::from("C:/Users/Public/mom-ai-debug.log")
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
