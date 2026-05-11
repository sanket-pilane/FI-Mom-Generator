use axum::{
    extract::State,
    http::{Method, StatusCode},
    routing::post,
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tauri::Emitter;
use tower_http::cors::{Any, CorsLayer};

const DEDUP_COOLDOWN_SECS: u64 = 30;

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct MeetingMember {
    pub name: String,
    pub email: Option<String>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MeetingPayload {
    pub platform: String,
    pub meeting_url: String,
    pub meeting_id: Option<String>,  // null until URL parse succeeds
    pub host: Option<String>,
    pub members: Vec<MeetingMember>,
    pub detected_at: String,
    pub tab_id: Option<u32>,         // null on early detection before SW fills it
}

#[derive(Clone)]
struct ServerState {
    app: AppHandle,
    seen: Arc<Mutex<HashMap<String, Instant>>>,
}

async fn handle_launch(State(state): State<ServerState>) -> StatusCode {
    if let Some(window) = state.app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    StatusCode::OK
}

async fn handle_meeting_detected(
    State(state): State<ServerState>,
    Json(payload): Json<MeetingPayload>,
) -> StatusCode {
    let now = Instant::now();
    let cooldown = Duration::from_secs(DEDUP_COOLDOWN_SECS);

    {
        let mut seen_map = state.seen.lock().unwrap();

        // Purge stale entries to avoid unbounded growth
        seen_map.retain(|_, last| now.duration_since(*last) < cooldown * 10);

        if let Some(ref id) = payload.meeting_id {
            if let Some(last) = seen_map.get(id) {
                if now.duration_since(*last) < cooldown {
                    return StatusCode::OK;
                }
            }
            seen_map.insert(id.clone(), now);
        }
    }

    let id_display = payload.meeting_id.as_deref().unwrap_or("unknown");
    println!("[FI-MOM] Meeting detected: {} on {}", id_display, payload.platform);

    match state.app.emit("extension-meeting-detected", &payload) {
        Ok(_) => StatusCode::OK,
        Err(e) => {
            eprintln!("[FI-MOM] Emit error: {e}");
            StatusCode::INTERNAL_SERVER_ERROR
        }
    }
}

pub async fn start_server(app: AppHandle) {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::POST, Method::OPTIONS])
        .allow_headers(Any);

    let state = ServerState {
        app,
        seen: Arc::new(Mutex::new(HashMap::new())),
    };

    let router = Router::new()
        .route("/meeting-detected", post(handle_meeting_detected))
        .route("/launch", post(handle_launch))
        .layer(cors)
        .with_state(state);

    let listener = tokio::net::TcpListener::bind("127.0.0.1:7734")
        .await
        .expect("[FI-MOM] Port 7734 bind failed");

    println!("[FI-MOM] Server listening on http://127.0.0.1:7734");

    axum::serve(listener, router)
        .await
        .expect("[FI-MOM] Server crashed");
}
