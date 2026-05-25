# Meeting 360 (FI MOM) — Comprehensive System Overview & Reference Manual

## 1. Document Control & Information

* **Document Title:** Meeting 360 (FI MOM) System Overview & Technical Reference
* **Author:** Fristine Tech Engineering
* **Date:** May 2026
* **Version:** 1.0.0
* **Target Audience:** System Architects, Developers, Operators, and Business Analysts

---

## 2. Executive Product Summary

**Meeting 360** (internally code-named **FI MOM**) is an enterprise-grade Windows desktop application built for professional operations teams. It is designed to capture live meeting audio, transcribe conversations with high speaker-identity accuracy, translate bilingual Hindlish to professional English, and automatically output structured Minutes of Meeting (MOM) documents under specialized templates.

### Key Capabilities:
1. **Diarized Live Transcription:** Integrates Deepgram Nova-3 API over WebSockets to capture audio and identify distinct speakers in real-time.
2. **Context-Aware Scrapers:** Chrome Extension content scripts scan Zoom, Google Meet, and Microsoft Teams browser tabs to auto-match attendee names with system-generated speaker IDs.
3. **Multi-Pass AI Repair:** Translates Hindi portions to English, strips conversational fillers, and corrects spelling mistakes.
4. **Local RAG Chat:** Runs a custom keyword scoring retrieval system locally to feed specific context fragments to Gemini, reducing token overhead by up to 95%.
5. **Specialized Operations Panels:** Context-specific live UI assistants (BA Panel, Sprint Review, Client Review) to map requirements gaps, decisions, and action items in real-time.

---

## 3. High-Level Architecture & Interaction Map

```mermaid
graph TB
    subgraph Browser ["Chrome Browser / Web Application"]
        ZoomPage["Live Meeting Page<br>(Zoom / Google Meet / Teams)"]
        Extension["Chrome Extension Content Script<br>- DOM scrapers & events<br>- Shadow DOM AI widget"]
        BgWorker["Extension Service Worker<br>- Alarms & offline queues<br>- Local HTTP sync"]
        
        ZoomPage -->|Speaker name updates| Extension
        Extension -->|Message Passing| BgWorker
    end

    subgraph DesktopApp ["Tauri Desktop App Workspace"]
        TauriServer["Tauri Rust Local HTTP Server (localhost:7734)<br>- Endpoints: /meeting-detected, /active-speaker, /ai-chat"]
        AudioCore["Audio Loop Module (WASAPI)<br>- Loopback system & mic mix"]
        ReactUI["Vite + React Frontend Webview<br>- Zustand state manager<br>- Local RAG token optimizer"]
        
        BgWorker -->|REST API calls| TauriServer
        TauriServer -->|Tauri Events| ReactUI
    end

    subgraph CloudServices ["External Services & APIs"]
        Deepgram["Deepgram Nova-3 (WebSocket)"]
        Gemini["Google Gemini 2.5 Flash / Flash Lite"]
        Supabase["Supabase Backend (DB, Auth, Storage)"]
    end

    AudioCore -->|WebSocket Binary Stream| Deepgram
    Deepgram -->|Transcription Texts| ReactUI
    ReactUI -->|Sliding Context API Calls| Gemini
    ReactUI -->|Backup Sync| Supabase
```

---

## 4. Codebase Directory Layout

```
mom-ai/
├── chrome-extension/         # Chrome Extension for meeting detection & scrapers
│   ├── background/           # Service worker managing background alarms & REST requests
│   ├── content/              # Content scripts: DOM scraper implementations (zoom.js, teams.js)
│   │   ├── scrapers/         # Platform-specific DOM scraper selectors
│   │   ├── utils/            # Helper utilities (sender, nameUtils, custom UI banners)
│   │   └── widgets/          # Shadow DOM Floating AI Chat + Notes widget UI
│   ├── icons/                # Extension logos and action badges
│   └── manifest.json         # Extension permission declaration (v3)
├── src/                      # Vite + React Frontend Application
│   ├── components/           # Reusable UI controls and side panels
│   │   ├── mom/              # MOM generation flow components (TranscriptReview, GapChatInterface)
│   │   ├── ui/               # Lower-level styled design components (Button, Input, Sheet)
│   │   ├── BAAssistantPanel.tsx   # Live BA meeting gaps extraction
│   │   ├── MeetingAiPanel.tsx     # In-app live transcript assistant chat
│   │   └── NotesPanel.tsx         # Quick in-app meeting notes collector
│   ├── hooks/                # Custom React hooks (useDeepgram, useGeminiRepair, etc.)
│   ├── pages/                # Parent page layouts (MeetingsPage, AuthPage, SettingsPage)
│   ├── store/                # Zustand client stores (transcriptStore, authStore, settingsStore)
│   └── utils/                # Helper libraries (llmClient.ts, meetingAi.ts, speakerMapper.ts)
├── src-tauri/                # Tauri Desktop App Configuration & Rust Backend
│   ├── src/                  # Rust source code
│   │   ├── meeting_server.rs # Local HTTP server listening on port 7734
│   │   ├── commands.rs       # Tauri frontend invokable Rust functions
│   │   └── main.rs           # Core Tauri launch configuration & tray management
│   └── tauri.conf.json       # App boundaries, permissions, and build configs
├── docs/                     # Industry & reference documentation folder
└── PROGRESS.md               # Continuous project milestone and session logging file
```

---

## 5. Technology Stack Specs

* **Desktop Shell Framework:** [Tauri v2](https://tauri.app/) + [Rust](https://www.rust-lang.org/)
* **Frontend Runtime:** [Vite](https://vitejs.dev/) + [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
* **Styling Engine:** Vanilla CSS + Tailwind v4 + Shadcn UI
* **Speech-To-Text API:** Deepgram Nova-3 API (Streaming WebSockets, language auto-detection, multi-speaker diarization)
* **LLM Reasoning & Chat:** Google Gemini API (Model: `gemini-2.5-flash` for chat & MOM; `gemini-2.5-flash-lite` for repair)
* **Database & Synchronization Platform:** [Supabase](https://supabase.com/) (PostgreSQL database client, Auth schemas, and Storage buckets)

---

## 6. Detailed Data Flows

### A. Live Transcription Flow
1. User starts recording in the React UI.
2. React app instructs Rust core to spin up the WASAPI loopback interface.
3. System output (call speaker) and local input (microphone) are mixed, resampled, and sent to Deepgram's streaming WebSockets API.
4. Deepgram outputs diarized text payloads.
5. `transcriptStore` registers raw segments with speaker hashes (e.g. `Speaker 0`, `Speaker 1`).

### B. Chrome Extension Context Mapping
1. Content script scraper matches the meeting window (e.g. Zoom's `.participants-item`).
2. Active speaker poller checks for talking indicators every 500ms.
3. Identified names are POSTed to Tauri's local HTTP server.
4. Tauri emits the information to the React app.
5. `speakerMapper.ts` replaces generic speaker numbers with actual participant names.

### C. Local RAG Token Optimization
1. User queries the meeting assistant in the sidebar.
2. The system tokenizes the query, strips stop words, and runs TF-IDF keyword frequency checks across all raw segments.
3. The top scoring chunks (up to 25 segments) are combined with the last 8 segments (immediate history) and the running meeting summary.
4. Prompt is shipped to Gemini with a forced provider override (`providerOverride: 'gemini'`).

---

## 7. Developer Setup & Build Manual

### Prerequisites
* [Node.js](https://nodejs.org/) (v18 or higher)
* [Rust Compiler](https://www.rust-lang.org/tools/install) (cargo, rustc)
* Windows SDK (for WASAPI system audio loopback capture)

### Step 1: Install Dependencies
Run in project root:
```bash
npm install
```

### Step 2: Configure Environment Variables
Create a `.env.local` file in the root directory:
```env
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### Step 3: Run the Application Locally
Run Tauri development server:
```bash
npm run tauri dev
```

### Step 4: Load Chrome Extension
1. Open Chrome browser and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (toggle in top right).
3. Click **Load unpacked** and select the `/chrome-extension` directory inside this project.

### Step 5: Build Production Binary
To pack the app for release:
```bash
npm run tauri build
```
The installer will be generated in `src-tauri/target/release/bundle/msi/`.

---

## 8. Troubleshooting & Common Fixes

### Extension Chat Widget Invisible on Zoom
* **Cause:** The meeting ID scraper failed on new Zoom URL routing variations like `/wc/join/` or subdomains.
* **Fix:** Check `getMeetingId(url)` regex in `chrome-extension/content/scrapers/zoom.js`. It must match subdomain patterns: `url.match(/zoom\.us\/(?:wc|j)\/(?:join\/|start\/)?(\d+)/)`.

### Invisible Text on Login Inputs
* **Cause:** Text rendered using the generic `text-foreground` variable resolved to dark gray when the operating system was in light theme, making it invisible on the dark backdrop.
* **Fix:** Enforce the `.dark` class on the parent div inside `src/pages/AuthPage.tsx` to force dark variables regardless of user theme settings.

### Chat Panel Not Answering Transcript
* **Cause:** The full transcript context size exceeded API token boundaries or caused extreme latency.
* **Fix:** Ensure `retrieveRelevantSegments` is properly invoked to truncate context size to 25 scored segments.
