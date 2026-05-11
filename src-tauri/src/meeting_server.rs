use axum::{
    extract::State,
    http::{HeaderValue, Method, StatusCode},
    routing::post,
    Json, Router,
};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri::Emitter;
use tower_http::cors::{Any, CorsLayer};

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
    pub meeting_id: String,
    pub host: Option<String>,
    pub members: Vec<MeetingMember>,
    pub detected_at: String,
    pub tab_id: u32,
}

async fn handle_meeting_detected(
    State(app): State<AppHandle>,
    Json(payload): Json<MeetingPayload>,
) -> StatusCode {
    println!("[FI-MOM] Meeting detected: {} on {}", payload.meeting_id, payload.platform);
    
    // emit to frontend — App.tsx listens to this
    match app.emit("extension-meeting-detected", &payload) {
        Ok(_) => StatusCode::OK,
        Err(e) => {
            eprintln!("[FI-MOM] Emit error: {e}");
            StatusCode::INTERNAL_SERVER_ERROR
        }
    }
}

pub async fn start_server(app: AppHandle) {
    let cors = CorsLayer::new()
        .allow_origin(Any)   // Chrome extension origin unpredictable — allow all
        .allow_methods([Method::POST, Method::OPTIONS])
        .allow_headers(Any);

    let router = Router::new()
        .route("/meeting-detected", post(handle_meeting_detected))
        .layer(cors)
        .with_state(app);

    let listener = tokio::net::TcpListener::bind("127.0.0.1:7734")
        .await
        .expect("[FI-MOM] Port 7734 bind failed");

    println!("[FI-MOM] Server listening on http://127.0.0.1:7734");

    axum::serve(listener, router)
        .await
        .expect("[FI-MOM] Server crashed");
}