  # FI MOM — Detailed Architecture Guide

  **Product**: Meeting 360 (internal name: FI MOM)  
  **Owner**: Pritam@fristinetech.com | **Dev**: sanket-pilane  
  **Stack**: Tauri v2 (Rust) + React 19 (TypeScript) + Vite 7

  ---

  ## 1. High-Level System Map

  ```
  ┌─────────────────────────────────────────────────────────────────────────────┐
  │                         TAURI DESKTOP APP (Windows)                         │
  │                                                                             │
  │  ┌──────────────────────────────────────────────────────────────────────┐   │
  │  │                    REACT FRONTEND (WebView2)                         │   │
  │  │                                                                      │   │
  │  │  App.tsx (state orchestrator)                                        │   │
  │  │    ├── useDeepgram (WebSocket STT)                                   │   │
  │  │    ├── useAudioCapture (Tauri IPC → Rust)                            │   │
  │  │    ├── useGeminiRepair (background AI repair loop)                   │   │
  │  │    ├── Zustand stores (11 stores, localStorage persist)              │   │
  │  │    └── Lazy-loaded pages / components                                │   │
  │  └──────────────────────────────────────────────────────────────────────┘   │
  │                          │  Tauri IPC (invoke/emit)                         │
  │  ┌──────────────────────────────────────────────────────────────────────┐   │
  │  │                       RUST BACKEND                                   │   │
  │  │                                                                      │   │
  │  │  commands.rs          — Tauri command handlers                       │   │
  │  │  audio/capture.rs     — CPAL 3-thread audio pipeline (Windows)       │   │
  │  │  audio/processor.rs   — Buffer collector + PCM mixer                 │   │
  │  │  detection/           — Process-poll meeting detector (5s loop)      │   │
  │  │  meeting_server.rs    — Axum HTTP server on :7734                    │   │
  │  └──────────────────────────────────────────────────────────────────────┘   │
  └─────────────────────────────────────────────────────────────────────────────┘
          │  WebSocket (wss://api.deepgram.com)        │  HTTP :7734
          ▼                                            ▼
    ┌─────────────┐                          ┌──────────────────────┐
    │  Deepgram   │                          │  Chrome Extension    │
    │  Nova-3 STT │                          │  (Manifest v3)       │
    └─────────────┘                          └──────────────────────┘
          │  REST / SSE                              │  HTTP POST
          ▼                                          ▼
    ┌─────────────────────────────────────────────────────────────┐
    │               External AI APIs                              │
    │  Gemini (generativelanguage.googleapis.com)                 │
    │  Groq   (api.groq.com — OpenAI-compatible)                  │
    └─────────────────────────────────────────────────────────────┘
          │  Supabase JS SDK
          ▼
    ┌─────────────┐
    │  Supabase   │  (optional cloud sync)
    │  Postgres   │
    └─────────────┘
  ```

  ---

  ## 2. Frontend Architecture

  ### 2.1 Navigation Model

  No React Router. Navigation is a single `view` state in `App.tsx`:

  ```typescript
  type View = 'transcript' | 'mom' | 'generatedMoms' | 'generatedFSDs' |
              'brief' | 'templates' | 'tasks' | 'meetings' | 'schedule' |
              'zohoMeetings' | 'analytics' | 'insights' | 'settings'
  ```

  All pages (except `TranscriptPage`) are **lazy-loaded** via `React.lazy()` — they load on first navigation. Transitions use `framer-motion` `AnimatePresence` with a 150ms fade.

  **Sidebar**: hover-expand (16px icon-only → 240px with labels). Active item gets gradient indicator.

  **Auth gate**: If `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` are set and no session exists, the entire app renders `AuthPage` instead of the main shell.

  ### 2.2 Pages

  | View ID | Component | Purpose |
  |---|---|---|
  | `transcript` | `TranscriptPage` | Live recording, transcript display, note-taking, MOM trigger |
  | `mom` | `MOMPage` | 3-step MOM workflow (review → gaps → preview) |
  | `generatedMoms` | `GeneratedMOMsPage` | Archive browse + search + re-export |
  | `generatedFSDs` | `GeneratedFSDsPage` | BRD/FSD archive with inline editing + cloud sync |
  | `brief` | `PreMeetingBriefPage` | Paste agenda/MOM → Gemini pre-meeting brief |
  | `templates` | `MOMTemplatesPage` | Template selector (Operation Team Doubts, Client Review) |
  | `tasks` | `TasksPage` | Task management with notifications |
  | `meetings` | `MeetingsPage` | Historical meeting search (full-text across transcripts + MOMs) |
  | `schedule` | `UpcomingSchedule` | Scheduled meetings from extension, join-and-record |
  | `zohoMeetings` | `ZohoMeetingsPage` | Zoho Meetings scheduling + management |
  | `analytics` | `AnalyticsPage` | Stub — planned: frequency, duration, speaker stats |
  | `insights` | `PlaceholderPage` | Stub — routes to placeholder |
  | `settings` | `SettingsPage` | API keys, audio config, AI models, integrations |

  ### 2.3 Component Hierarchy

  ```
  App.tsx
  ├── nav (sidebar)
  ├── MeetingDetectedBanner        — process-poll banner (Zoom/Teams/Webex detected)
  ├── TranscriptPage
  │   ├── TranscriptPanel          — live segment display, speaker pills
  │   ├── StatusBar                — recording status, repair status, mute toggles
  │   ├── MeetingAiPanel           — live AI panel (summary, decisions, blockers, Q&A)
  │   └── NotesPanel               — manual note-taking during recording
  ├── MOMPage
  │   ├── TranscriptReview         — Step 1: transcript display, repair trigger, generate
  │   ├── GapChatInterface         — Step 2: conversational gap-fill (optional)
  │   └── MOMPreview               — Step 3: editable MOM, PDF/DOCX export
  ├── SetupModal                   — attendee list, keyterms, meeting type, BA context
  ├── MeetingDetectedModal         — extension-triggered join prompt
  ├── MindmapCanvas                — thread/meeting visual board (drag, link, Gemini chat)
  ├── VoiceEnrollment              — voice biometrics enrollment UI
  └── UpcomingSchedule             — scheduled meeting list, join-and-record button
  ```

  ---

  ## 3. Zustand State Management

  All stores use `zustand/persist` → `localStorage`. Transient UI state (loading flags, errors) is excluded via `partialize`.

  ### Store Inventory

  | Store | localStorage key | Version | Key state |
  |---|---|---|---|
  | `settingsStore` | `mom-ai-settings` | v9 | API keys, models, language, theme, Zoho creds, savedParticipants |
  | `meetingStore` | `mom-ai-meetings` | — | meetings[] (max 100), cloudSyncStatus per record |
  | `transcriptStore` | `mom-ai-transcript` | — | segments[], speakerMap, meetingAttendees, runningSummary |
  | `momStore` | `fi-mom-workflow` | v2 | MOM workflow: step, transcript, gapAnalysis, questions, generatedMOM |
  | `momArchiveStore` | `fi-mom-generated-moms` | — | moms[] with cloudSyncStatus |
  | `fsdArchiveStore` | — | — | fsds[] with cloudSyncStatus |
  | `momTemplateStore` | `fi-mom-template` | — | selectedTemplateId |
  | `scheduledMeetingStore` | — | — | scheduled meetings from extension, Supabase sync |
  | `authStore` | — | — | Supabase session, user, initialized flag |
  | `taskStore` | — | — | Tasks with due dates, completion, notifications |
  | `threadStore` | — | — | Meeting thread graph (nodes, edges for MindmapCanvas) |
  | `baStore` | — | — | Business Analyst context for requirement-gathering meetings |

  ### settingsStore v9 Migration Chain

  ```
  v1: add sheetsIntegration
  v2: clean sheetsIntegration (drop obsolete fields)
  v3: add geminiRepairModel, groqRepairModel (two-model split)
  v4: add geminiLiveModel
  v7: add Zoho OAuth fields (clientId, clientSecret, refreshToken, zsoid)
  v8: add zohoZuid
  v9: add savedParticipants[], userProfile{}
  ```

  ### MOMStore — Workflow State Machine

  ```
  'review' ──[completeLayerOne]──► 'gaps' ──[nextStep]──► 'preview'
    │                                                         │
    └──────[setRepairedAndSkipGaps (skip gaps)]───────────────┘
  ```

  `maxStepIndex` tracks the highest step reached. `goToStep` refuses backward navigation past `maxStepIndex`. Transient fields (`isProcessing`, `isGeneratingMOM`, errors) are excluded from persistence.

  ---

  ## 4. Audio Pipeline (Windows)

  ### 4.1 Three-Thread Architecture

  ```
  OS audio devices
        │
        ├─── Thread 1 (mic)
        │    CPAL default input device
        │    → build_collector_stream()
        │    → writes f32 samples to mic_buf (VecDeque<f32>)
        │
        ├─── Thread 2 (loopback, per output device)
        │    WASAPI loopback on each output endpoint
        │    → build_collector_stream()
        │    → writes f32 samples to loopback_bufs[n]
        │
        └─── Thread 3 (mixer emitter — main capture thread)
            run_mixer_emitter()
            Every ~20ms: reads mic_buf + all loopback_bufs
            Mixes into stereo Int16 buffer:
              Channel 0 = mic (local speaker)
              Channel 1 = loopback (remote audio)
            Applies mic_muted / system_muted AtomicBool gates
            → app.emit("audio-chunk", base64_encoded_pcm)
  ```

  Each thread calls `CoInitializeEx(COINIT_MULTITHREADED)` — required for WASAPI on Windows.

  Stop: sets `is_running = false`, all threads drain and exit naturally (no forced kill).

  ### 4.2 Frontend Audio Path

  ```
  useAudioCapture
    → invoke('start_audio_capture')              [Tauri IPC]
    → listen('audio-chunk', handler)
    → handler decodes base64 → ArrayBuffer
    → calls onChunk(buffer)

  App.tsx handleAudioChunk(buffer):
    → sendChunk(buffer)                          [→ Deepgram WebSocket]
    → extract channel-0 (mic) samples for voice biometrics
    → accumulate 240,000 samples (~5s at 48kHz)
    → runLiveVoiceMatching(allSamples, 48000, enrolled)
  ```

  ### 4.3 macOS

  Mic-only via CPAL. WASAPI loopback is Windows-specific. `processor.rs` has `// TODO Phase 2: implement ScreenCaptureKit`.

  ---

  ## 5. Transcription Pipeline

  ### 5.1 Deepgram WebSocket (`useDeepgram`)

  **Connection params**:
  - Model: `nova-3`
  - Encoding: `linear16`, sample rate: `48000`, channels: 2 (Windows) / 1 (macOS)
  - Features: `smart_format`, `punctuate`, `diarize`, `numerals`, `interim_results`, `endpointing=300ms`, `utterance_end_ms=1000`, `vad_events`
  - Language: settings value (`en-IN` default; `multi` maps to `hi` — Nova-3 handles Hinglish)
  - Keyterms: injected as repeated `keyterm=` params

  **Reconnect**: exponential backoff, `1500 * 2^attempt` ms delay, max 5 attempts. KeepAlive ping every 4s.

  **Audio buffering**: up to 80 chunks queued while disconnected, flushed on reconnect.

  ### 5.2 Transcript Event → Segment

  ```
  Deepgram WS message
    → parse channel_index, alternatives[0], words[]
    → compute avgWordConfidence from words
    → speakerId = words[0].speaker
    → lowConfidence = avgWordConfidence < settings.confidenceThreshold (default 0.75)
    → emit TranscriptEvent{type: FINAL|INTERIM, speakerId, channelIndex, ...}

  App.tsx onTranscript callback:
    FINAL:
      → speakerMapper.scanContextForNames(text, knownNames, speakerId)
      → if activeSpeaker within 4.5s: speakerMapper.assignName(speakerId, activeSpeakerName)
      → if channelIndex === 0: assign mic speaker (local user / biometric match)
      → if channelIndex === 1: prevent re-assigning remote speakers to host name
      → addSegment({speakerId, speakerName, speakerColor, text, confidence, timestamp, ...})
    INTERIM:
      → setInterim(text)
  ```

  ### 5.3 Speaker Resolution Priority

  1. Voice biometrics match (ECAPA-TDNN, cosine similarity > 0.65)
  2. Active speaker signal from Chrome extension (within 4.5s window)
  3. Channel index 0 → local user (from auth profile or first attendee)
  4. `speakerMapper.scanContextForNames` — self-introduction detection in transcript text
  5. Fallback: `Speaker {id}`

  ---

  ## 6. AI Repair Pipeline (`useGeminiRepair`)

  ### 6.1 Live Repair Loop

  Triggered by `startRepairLoop()`, runs every **90s** (English) / **30s** (Hinglish).

  **Gate conditions** (must all pass):
  - ≥5 new segments since last repair (≥3 for Hinglish)
  - At least 1 `lowConfidence` segment in last 90s window (skipped for Hinglish)
  - No in-flight repair (`inFlightRef`)

  **Batch**: last 90s of segments → `buildRepairPrompt()` → `callLLM` with lighter repair model → JSON array response → `updateSegment()` for changed segments.

  ### 6.2 Final Repair Pass

  Called in `handleStopRecording()` after streams stop. Processes all unrepaired segments (or Devanagari-containing segments in Hinglish mode) in 40-segment chunks sequentially. Uses `maxOutputTokens: 8192` vs live loop's `4096`.

  ### 6.3 Repair Prompt Structure

  Input: `[{ id, speakerName, text }]` JSON array  
  Output: same structure with corrections  
  Instructions: fix Indian names, domain jargon, ASR errors, Hinglish → English translation, no content changes.

  Uses `modelOverride` → `geminiRepairModel` / `groqRepairModel` (lighter model than generation).

  ---

  ## 7. LLM Client (`llmClient.ts`)

  Unified dispatcher for Gemini REST and Groq (OpenAI-compatible):

  ```typescript
  callLLM(prompt, options)     // single-shot
  streamLLM(prompt, options, onDelta)  // SSE streaming
  ```

  **Provider selection**: `options.providerOverride || settings.llmProvider`  
  **Model selection**: `options.modelOverride || settings.geminiModel/groqModel`

  **Gemini**: `POST /v1beta/models/{model}:generateContent` (or `:streamGenerateContent?alt=sse`)  
  **Groq**: `POST /openai/v1/chat/completions` with `Authorization: Bearer {key}`

  JSON mode: Gemini uses `responseMimeType: application/json` + `responseSchema`. Groq appends "Return your response as a valid JSON object." to prompt + `response_format: {type: json_object}`.

  Streaming fallback: if `response.body` is missing (old WebView2), falls back to non-streaming `callGemini/callGroq`.

  ---

  ## 8. MOM Generation Workflow

  ### 8.1 Three-Step Flow

  ```
  TranscriptPage "Generate MOM"
    → momStore.setTranscript(formatTranscriptAsTxt(segments), 'Current transcript')
    → setView('mom')

  Step 1 — TranscriptReview:
    if isFullyRepaired && source === 'Current transcript':
      skip re-repair
    else:
      repair transcript with repairModel

    detectMOMGaps(transcript) → GapAnalysis {
      meetingTitle, meetingDate, meetingTime, mode, attendees, agenda,
      missingFields[], extractedPoints[], extractedDecisions[], extractedActionItems[]
    }

    streamGenerateMOM(transcript + metadata) → GeneratedMOM (streaming)
      → status messages: "Repairing..." → "Analyzing metadata..." → streaming progress
      → archives to momArchiveStore
      → setGeneratedMOM() → advances to 'preview' step

  Step 2 — GapChatInterface (optional "Add Context" nav):
    Conversational Q&A for missing fields
    buildQuestionsFromGaps(gapAnalysis) → GapQuestion[]
    Pre-gen fires on mount

  Step 3 — MOMPreview:
    Renders generatedMOM from store (editable)
    Amber banner: shows clarification_questions + low_confidence_items from Gemini
    Export: PDF (jsPDF) or DOCX (docx lib) → save_export_file Tauri command
    → archives to momArchiveStore + cloud sync
  ```

  ### 8.2 Transcript Pre-Processing

  `stripTranscriptForLLM(transcript)` — removes decorative headers/footers before every LLM call.

  Meeting duration: `segments[last].timestamp - meetingStartTime` (ms → minutes) passed as structured metadata.

  ### 8.3 GeneratedMOM Schema

  ```typescript
  interface GeneratedMOM {
    metadata: { title, date, time, mode, location, duration, attendees[], agenda[] }
    points_discussed: { serial, point, sub_points[], speaker }[]
    decisions: { serial, decision, owner, target_date }[]
    action_items: { serial, task, owner, priority, due_date, status }[]
    next_meeting: { date, time, agenda[] } | null
    clarification_questions: string[]
    low_confidence_items: string[]
  }
  ```

  ---

  ## 9. Rust Backend

  ### 9.1 Tauri Commands (`commands.rs`)

  | Command | Description |
  |---|---|
  | `start_audio_capture` | Launches 3-thread CPAL pipeline |
  | `stop_audio_capture` | Sets `is_running=false`, drains threads |
  | `set_mic_muted(bool)` | Atomic flag, checked by mixer thread |
  | `set_system_muted(bool)` | Atomic flag, checked by mixer thread |
  | `get_meeting_status` | Returns current `MeetingInfo` from detector |
  | `get_runtime_diagnostics` | WebView2 registry check + CPAL device enumeration |
  | `save_transcript` | Dialog → write TXT |
  | `load_transcript` | Dialog → read TXT |
  | `save_meeting_file(name, content)` | Auto-saves to `AppData/meetings/` |
  | `save_export_file(name, base64)` | Dialog → decode base64 → write binary (PDF/DOCX) |
  | `complete_ai_chat(requestId, answer, error)` | Resolves pending oneshot channel for /ai-chat endpoint |

  ### 9.2 HTTP Server (`meeting_server.rs`)

  **Axum** on `127.0.0.1:7734`. CORS: `allow_origin(Any)`, methods `POST + OPTIONS`.

  | Endpoint | Handler | Behavior |
  |---|---|---|
  | `POST /meeting-detected` | `handle_meeting_detected` | 30s dedup per `meetingId` → emit `extension-meeting-detected` |
  | `POST /meeting-update` | `handle_meeting_update` | Emit `extension-meeting-detected` unconditionally |
  | `POST /active-speaker` | `handle_active_speaker` | Emit `extension-active-speaker` |
  | `POST /meeting-note` | `handle_meeting_note` | Emit `extension-meeting-note` |
  | `POST /ai-chat` | `handle_ai_chat` | Emit `extension-ai-chat-request` → wait on oneshot (45s timeout) → return answer |
  | `POST /launch` | `handle_launch` | `window.show() + unminimize() + set_focus()` |
  | `POST /scheduled-meeting` | `handle_scheduled_meeting` | Emit `extension-scheduled-meeting` |

  **AI Chat flow**: Extension → `/ai-chat` → Rust emits `extension-ai-chat-request` event → Frontend `handleExtensionAiChat()` calls `callLLM()` → Frontend `invoke('complete_ai_chat', {requestId, answer})` → Rust resolves oneshot → HTTP response.

  ### 9.3 Meeting Detector (`detection/meeting_detector.rs`)

  5-second poll loop via `start_detection_loop()`. Exits when `app.webview_windows().is_empty()`.

  **Windows**: `tasklist /FO CSV /NH` → scan for `zoom`, `teams`, `webex` in process names.  
  **macOS**: `ps -axo comm` → same scan.  
  **Linux**: returns `vec![]` (unsupported).

  Emits `meeting-detected` on first detect, `meeting-ended` on disappear. State: `last_detected: Option<Platform>`.

  **Note**: Google Meet detection removed (false-positive on any Chrome/Edge). Now handled by Chrome extension.

  ---

  ## 10. Chrome Extension

  **Manifest v3**, version 1.2.0.

  ### 10.1 Content Scripts

  **Meeting pages** (Google Meet, Zoom web, Zoho Meeting, Teams, Webex):
  - `waitFor.js` — DOM polling utility
  - `sender.js` — HTTP client to POST to `:7734`
  - `banner.js` — in-page recording indicator banner
  - `nameUtils.js` — attendee name normalization
  - `scrapers/googleMeet.js` — participant list, active speaker DOM scraping
  - `scrapers/zoom.js` — Zoom web client participant scraping
  - `scrapers/zohoMeeting.js` — Zoho Meeting participant scraping
  - `scrapers/teams.js` — Teams participant scraping
  - `scrapers/webex.js` — Webex participant scraping
  - `widgets/aiChatWidget.js` — in-page floating chat widget (calls `/ai-chat`)
  - `content/index.js` — orchestrator, selects correct scraper by URL

  **Webmail pages** (Gmail, Zoho Mail):
  - `sender.js`
  - `scrapers/webmailScraper.js` — scans email threads for meeting invites → POST `/scheduled-meeting`

  ### 10.2 Background Service Worker

  Receives messages from content scripts, manages storage, handles cross-tab deduplication.

  ### 10.3 Data Flows from Extension

  ```
  Meeting detected:
    content script → POST /meeting-detected → Rust → emit extension-meeting-detected
    → App.tsx listener → setExtensionMeeting() → MeetingDetectedModal shown

  Active speaker changed:
    content script → POST /active-speaker → Rust → emit extension-active-speaker
    → App.tsx listener → activeSpeakerRef.current = {name, receivedAt: Date.now()}
    → onTranscript FINAL handler: if within 4.5s, assign name to speakerId

  Meeting note:
    AI chat widget → POST /meeting-note → Rust → emit extension-meeting-note
    → App.tsx listener → transcriptStore.addNote(text, 'extension')

  AI chat:
    AI chat widget → POST /ai-chat (blocks) → Rust oneshot → emit extension-ai-chat-request
    → App.tsx listener → callLLM with RAG over transcript → invoke complete_ai_chat
    → Rust resolves oneshot → HTTP 200 with answer

  Scheduled meeting (from webmail):
    webmailScraper → POST /scheduled-meeting → Rust → emit extension-scheduled-meeting
    → App.tsx listener → scheduledMeetingStore.addMeeting() → auto-save attendees to savedParticipants
    → Supabase sync if user authenticated
  ```

  ---

  ## 11. Cloud Sync (`syncEngine.ts`)

  Initialized on app start, also fires on `window.online` event.

  Scans all three archives for `cloudSyncStatus === 'failed' | 'pending'`:
  1. **Meetings** → `saveMeetingToCloud()` → `mom_ai_meetings` Supabase table
  2. **MOMs** → `saveGeneratedMOMToCloud()` → `fi_generated_moms` Supabase table
  3. **FSDs** → `saveFSDToCloud()` → FSDs Supabase table

  Singleton guard (`isSyncing`) prevents parallel runs. Updates `cloudSyncStatus` to `synced | skipped | failed` per record.

  On stop-recording: Supabase sync fires with 2s delay (allows Tauri file save to complete first).

  ### Supabase Schema

  **`mom_ai_meetings`**: id, title, file_name, transcript_text, created_at, started_at, ended_at, duration_seconds, speakers[], summary{}, segments[], interim_text

  **`fi_generated_moms`**: id, title, meeting_date, mom_json{}, created_at, updated_at

  ---

  ## 12. Voice Biometrics

  **Worker**: `src/workers/voiceBiometrics.worker.ts` — ECAPA-TDNN ONNX model.

  **Enrollment**: `VoiceEnrollment` component → records audio → extracts embedding → stores in `localStorage` as `mom-ai-voice-prints: [{name, embedding: Float32Array}]`.

  **Live matching** (in `App.tsx handleAudioChunk`):
  - Accumulate channel-0 (mic) samples across chunks
  - Every 240,000 samples (~5s at 48kHz): `extractEmbedding(allSamples, 48000)`
  - Compare against all enrolled voices via `cosineSimilarity`
  - Threshold: `> 0.65`
  - On match: `speakerMapper.assignName(channelZeroSpeakerId, matchedName)` + toast notification

  ---

  ## 13. Integrations

  ### Google Sheets (`sheetsAdapter.ts`, `sheetsDispatch.ts`, `standupParser.ts`)

  HMAC-signed POST to user-configured Google Apps Script web app URL. Dispatches MOM action items as standup/task data. Configured in Settings → Integrations.

  ### Zoho Meetings (`zohoMeetingClient.ts`, `ZohoMeetingsPage`)

  OAuth2 with refresh token. Zoho Meeting API for scheduling, participant tracking, session store. Configured in Settings → Zoho. Credentials: `clientId`, `clientSecret`, `refreshToken`, `zsoid`, `zohoZuid`.

  ---

  ## 14. Key Data Flow Summaries

  ### 14.1 Recording Start

  ```
  User clicks Record → SetupModal (attendees, keyterms, domainTerms, meetingType)
  → handleStartRecording():
    1. clearAll() — reset transcriptStore
    2. speakerMapper.init(attendees)
    3. useDeepgram.connect({apiKey, keyterms, language, channels: 2})
    4. startCapture() — invoke('start_audio_capture')
    5. startRepairLoop({geminiApiKey, domainContext, domainTerms, speakerNames})
    6. setRecording(true)
  ```

  ### 14.2 Recording Stop

  ```
  handleStopRecording():
    1. stopCapture() + disconnect() + stopRepairLoop()
    2. setRecording(false) (immediate UI update)
    3. finalizeRepair() — process all unrepaired segments in 40-seg chunks
    4. transcriptStore.setFullyRepaired(true)
    5. buildLocalSummary(segments) → lightweight summary
    6. meetingRecord = {title, createdAt, startedAt, endedAt, durationSeconds,
                        fileName, platform, segments, speakers, notes, ...}
    7. addMeeting(meetingRecord) → meetingStore (localStorage)
    8. saveMeetingFile() → invoke('save_meeting_file') → AppData/meetings/{filename}.txt
    9. saveMeetingToCloud() with 2s delay → Supabase (updates cloudSyncStatus)
  ```

  ### 14.3 MOM Generation (Step 1)

  ```
  TranscriptReview component mounts:
    1. if !isFullyRepaired: repairTranscript() via callLLM(repairModel)
    2. detectMOMGaps(transcript) → GapAnalysis (LLM call, JSON mode)
    3. streamGenerateMOM(transcript + gapAnalysis metadata) → streaming SSE
      → onDelta updates UI progressively
      → full response → parse GeneratedMOM JSON
    4. momArchiveStore.addGeneratedMOM(mom) — local archive
    5. momStore.setGeneratedMOM(mom) — advances to 'preview' step
    6. saveGeneratedMOMToCloud(mom) — async Supabase sync
  ```

  ---

  ## 15. Configuration & Environment

  ### Environment Variables (dev only — prod uses Settings UI)

  | Variable | Purpose |
  |---|---|
  | `VITE_GEMINI_API_KEY` | Dev fallback for Gemini key |
  | `VITE_DEEPGRAM_API_KEY` | Dev fallback for Deepgram key |
  | `VITE_SUPABASE_URL` | Required for cloud sync + auth |
  | `VITE_SUPABASE_ANON_KEY` | Required for cloud sync + auth |
  | `VITE_SUPABASE_MEETINGS_TABLE` | Default: `mom_ai_meetings` |
  | `VITE_SUPABASE_MOMS_TABLE` | Default: `fi_generated_moms` |

  ### Default AI Models

  | Purpose | Gemini | Groq |
  |---|---|---|
  | MOM generation | `gemini-2.5-flash` | `llama-3.3-70b-versatile` |
  | Transcript repair | `gemini-2.5-flash-lite` | `llama-3.1-8b-instant` |
  | Live voice (future) | `gemini-2.5-flash-native-audio-preview-12-2025` | — |

  ### Tauri Capabilities

  `src-tauri/capabilities/default.json`: `core:default`, event listen/emit, window drag, dialog save/open, `fs:allow-write-text-file`. Audio access is OS-level (CPAL), not browser Web API — no microphone capability declaration needed.

  ---

  ## 16. Known Architectural Constraints

  | Constraint | Impact |
  |---|---|
  | Windows-only WASAPI loopback | macOS captures mic only; system audio TODO |
  | WebView2 `embedBootstrapper` | Requires internet on first install (offline install = +150MB) |
  | `runingSummary` typo in transcriptStore | Cosmetic, propagated to all consumers |
  | Meeting detector 5s poll never stops | Thread persists even after window close (low impact) |
  | API keys in localStorage (plaintext) | Security concern; `tauri-plugin-keyring` planned |
  | `upsertMeetings` `updatedAt` fallback | Old records use `createdAt` for conflict resolution |
  | Deepgram `multi` language mode | Nova-3 Hinglish behavior not well-tested; may degrade diarization |

  ---

  ## 17. Dev Commands

  ```bash
  npm run tauri dev          # Frontend + Tauri (hot-reload)
  npm run dev                # Frontend only (browser preview)
  npx tsc --noEmit           # TypeScript check
  cargo check                # Rust check (run in src-tauri/)
  npm run tauri build        # Production installer
  ```

  Production logs: `Desktop/mom-ai-debug.log` (simplelog, configured in `main.rs`).
