use axum::{
    extract::State,
    http::{Method, StatusCode},
    response::{IntoResponse, Response},
    routing::post,
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tauri::Emitter;
use tokio::sync::oneshot;
use tokio::time::timeout;
use tower_http::cors::{Any, CorsLayer};

const DEDUP_COOLDOWN_SECS: u64 = 30;
const AI_CHAT_TIMEOUT_SECS: u64 = 45;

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
    pub meeting_id: Option<String>,
    pub host: Option<String>,
    pub members: Vec<MeetingMember>,
    pub detected_at: String,
    pub tab_id: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSpeakerPayload {
    pub platform: String,
    pub meeting_url: String,
    pub meeting_id: Option<String>,
    pub speaker_name: String,
    pub detected_at: String,
    pub tab_id: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MeetingNotePayload {
    pub platform: Option<String>,
    pub meeting_id: Option<String>,
    pub text: String,
    pub timestamp: Option<u64>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledMeetingAttendee {
    pub name: String,
    pub email: Option<String>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledMeetingPayload {
    pub title: String,
    pub description: Option<String>,
    pub start_time: String,
    pub meeting_link: String,
    pub platform: String,
    pub organizer: Option<String>,
    pub attendees: Vec<ScheduledMeetingAttendee>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub prompt: String,
    pub meeting_id: Option<String>,
    pub use_transcript_context: Option<bool>,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AiChatEvent {
    pub request_id: String,
    pub prompt: String,
    pub meeting_id: Option<String>,
    pub use_transcript_context: bool,
}

#[derive(Default)]
pub struct PendingAiChat(pub Mutex<HashMap<String, oneshot::Sender<Result<String, String>>>>);

#[derive(Clone)]
struct ServerState {
    app: AppHandle,
    seen: Arc<Mutex<HashMap<String, Instant>>>,
    request_counter: Arc<AtomicU64>,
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

async fn handle_meeting_update(
    State(state): State<ServerState>,
    Json(payload): Json<MeetingPayload>,
) -> StatusCode {
    match state.app.emit("extension-meeting-detected", &payload) {
        Ok(_) => StatusCode::OK,
        Err(e) => {
            eprintln!("[FI-MOM] Meeting update emit error: {e}");
            StatusCode::INTERNAL_SERVER_ERROR
        }
    }
}

async fn handle_active_speaker(
    State(state): State<ServerState>,
    Json(payload): Json<ActiveSpeakerPayload>,
) -> StatusCode {
    if payload.speaker_name.trim().is_empty() {
        return StatusCode::OK;
    }

    match state.app.emit("extension-active-speaker", &payload) {
        Ok(_) => StatusCode::OK,
        Err(e) => {
            eprintln!("[FI-MOM] Active speaker emit error: {e}");
            StatusCode::INTERNAL_SERVER_ERROR
        }
    }
}

async fn handle_meeting_note(
    State(state): State<ServerState>,
    Json(payload): Json<MeetingNotePayload>,
) -> StatusCode {
    if payload.text.trim().is_empty() {
        return StatusCode::BAD_REQUEST;
    }

    match state.app.emit("extension-meeting-note", &payload) {
        Ok(_) => StatusCode::OK,
        Err(e) => {
            eprintln!("[FI-MOM] Meeting note emit error: {e}");
            StatusCode::INTERNAL_SERVER_ERROR
        }
    }
}

async fn handle_scheduled_meeting(
    State(state): State<ServerState>,
    Json(payload): Json<ScheduledMeetingPayload>,
) -> StatusCode {
    println!(
        "[FI-MOM] Scheduled meeting received: {} on {} at {}",
        payload.title, payload.platform, payload.start_time
    );

    match state.app.emit("extension-scheduled-meeting", &payload) {
        Ok(_) => StatusCode::OK,
        Err(e) => {
            eprintln!("[FI-MOM] Scheduled meeting emit error: {e}");
            StatusCode::INTERNAL_SERVER_ERROR
        }
    }
}

async fn handle_ai_chat(
    State(state): State<ServerState>,
    Json(payload): Json<AiChatRequest>,
) -> Response {
    let prompt = payload.prompt.trim().to_string();
    if prompt.is_empty() {
        return (StatusCode::BAD_REQUEST, "Empty prompt").into_response();
    }

    let request_id = format!(
        "aichat-{}-{}",
        Instant::now().elapsed().as_nanos(),
        state.request_counter.fetch_add(1, Ordering::Relaxed)
    );

    let (tx, rx) = oneshot::channel::<Result<String, String>>();

    let pending = state.app.state::<PendingAiChat>();
    {
        let mut map = pending.0.lock().unwrap();
        map.insert(request_id.clone(), tx);
    }

    let event = AiChatEvent {
        request_id: request_id.clone(),
        prompt,
        meeting_id: payload.meeting_id,
        use_transcript_context: payload.use_transcript_context.unwrap_or(true),
    };

    if let Err(e) = state.app.emit("extension-ai-chat-request", &event) {
        let mut map = pending.0.lock().unwrap();
        map.remove(&request_id);
        eprintln!("[FI-MOM] AI chat emit error: {e}");
        return (StatusCode::INTERNAL_SERVER_ERROR, "Failed to dispatch chat request").into_response();
    }

    match timeout(Duration::from_secs(AI_CHAT_TIMEOUT_SECS), rx).await {
        Ok(Ok(Ok(answer))) => Json(serde_json::json!({ "answer": answer })).into_response(),
        Ok(Ok(Err(err))) => (StatusCode::INTERNAL_SERVER_ERROR, err).into_response(),
        Ok(Err(_)) | Err(_) => {
            let mut map = pending.0.lock().unwrap();
            map.remove(&request_id);
            (StatusCode::GATEWAY_TIMEOUT, "App did not respond within timeout").into_response()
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
        request_counter: Arc::new(AtomicU64::new(0)),
    };

    let router = Router::new()
        .route("/meeting-detected", post(handle_meeting_detected))
        .route("/meeting-update", post(handle_meeting_update))
        .route("/active-speaker", post(handle_active_speaker))
        .route("/meeting-note", post(handle_meeting_note))
        .route("/ai-chat", post(handle_ai_chat))
        .route("/launch", post(handle_launch))
        .route("/scheduled-meeting", post(handle_scheduled_meeting))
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
