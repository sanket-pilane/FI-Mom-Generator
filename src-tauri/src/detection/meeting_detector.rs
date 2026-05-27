use tauri::Emitter;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub enum Platform {
    Zoom,
    MicrosoftTeams,
    GoogleMeet,
    Webex,
    Unknown,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct MeetingInfo {
    pub platform: Platform,
    pub process_name: String,
    pub is_dedicated_app: bool,
}

#[cfg(target_os = "windows")]
fn get_running_processes() -> Vec<String> {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let output = std::process::Command::new("tasklist")
        .args(["/FO", "CSV", "/NH"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    match output {
        Ok(o) => String::from_utf8_lossy(&o.stdout)
            .lines()
            .map(|l| l.to_lowercase())
            .collect(),
        Err(_) => vec![],
    }
}

#[cfg(target_os = "macos")]
fn get_running_processes() -> Vec<String> {
    let output = std::process::Command::new("ps")
        .args(["-axo", "comm"])
        .output();

    match output {
        Ok(o) => String::from_utf8_lossy(&o.stdout)
            .lines()
            .map(|l| l.to_lowercase())
            .collect(),
        Err(_) => vec![],
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn get_running_processes() -> Vec<String> {
    vec![]
}

pub fn detect_meeting(processes: Vec<String>) -> Option<MeetingInfo> {
    for process in processes.iter() {
        if process.contains("zoom") {
            return Some(MeetingInfo {
                platform: Platform::Zoom,
                process_name: process.clone(),
                is_dedicated_app: true,
            });
        }
        if process.contains("teams") {
            return Some(MeetingInfo {
                platform: Platform::MicrosoftTeams,
                process_name: process.clone(),
                is_dedicated_app: true,
            });
        }
        if process.contains("webex") {
            return Some(MeetingInfo {
                platform: Platform::Webex,
                process_name: process.clone(),
                is_dedicated_app: true,
            });
        }
    }

    None
}

pub fn get_current_meeting() -> Option<MeetingInfo> {
    let processes = get_running_processes();
    detect_meeting(processes)
}

pub fn start_detection_loop(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        use tauri::Manager;
        let mut last_detected: Option<Platform> = None;
        loop {
            if app.webview_windows().is_empty() {
                log::info!("No active windows detected. Stopping meeting detection loop thread.");
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(5));
            let processes = get_running_processes();
            let current = detect_meeting(processes);

            match (&last_detected, &current) {
                (None, Some(info)) => {
                    app.emit("meeting-detected", info).ok();
                    // Using core::mem::discriminant or clone here
                    // Wait, we can't clone Platform if we want to check variant easily later.
                    // But here it just sets last_detected.
                    last_detected = Some(info.platform.clone());
                }
                (Some(_), None) => {
                    app.emit("meeting-ended", ()).ok();
                    last_detected = None;
                }
                _ => {}
            }
        }
    });
}
