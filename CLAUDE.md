# FI MOM — CLAUDE.md

Project context for resuming work efficiently. Owner: Pritam@fristinetech.com. Dev: sanket-pilane.

---

## Project Summary

**FI MOM** is a Windows desktop app (Tauri v2) for Fristine Tech's internal operations team. It records meeting audio (mic + system audio), transcribes live via Deepgram, repairs transcripts with Gemini, and generates structured Minutes of Meeting (MOM) documents through a 3-step AI workflow. MOMs can be exported to PDF/DOCX and optionally synced to Supabase.

Primary users: Indian B2B operations team. Transcripts contain Hinglish, Indian names, domain-specific jargon.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Desktop shell | Tauri v2 (Rust backend) |
| Frontend | React 19, TypeScript, Vite 7 |
| Styling | Tailwind CSS v4, shadcn/ui primitives |
| State | Zustand v5 (persist middleware to localStorage) |
| STT | Deepgram Nova-3 (WebSocket, diarization) |
| AI | Gemini (generation default `gemini-2.5-flash`, repair default `gemini-2.5-flash-lite`) or Groq (generation default `llama-3.3-70b-versatile`, repair default `llama-3.1-8b-instant`) |
| Audio (Windows) | CPAL + WASAPI loopback (3-thread: mic + loopback + mixer) |
| Cloud (optional) | Supabase (meetings + MOMs sync) |
| Exports | jsPDF, docx library |

**Rust crates**: tauri 2, cpal 0.15, anyhow, serde, base64, simplelog, windows 0.52 (`Win32_Media_Audio`, `Win32_System_Com`).

---

## Directory Layout

```
src/
  pages/          TranscriptPage, MOMPage, MeetingsPage, GeneratedMOMsPage,
                  SettingsPage, AnalyticsPage, PreMeetingBriefPage, MOMTemplatesPage
  components/
    mom/          TranscriptReview, GapChatInterface, MOMPreview
    ui/           shadcn primitives (button, badge, card, scroll-area, etc.)
    SetupModal, TranscriptPanel, MeetingAiPanel, StatusBar, MeetingDetectedBanner
  store/          meetingStore, transcriptStore, momStore, momArchiveStore,
                  settingsStore, momTemplateStore
  hooks/          useDeepgram, useAudioCapture, useGeminiRepair
  utils/          momAi, momPrompts, momFormatter, momExport, momTemplates,
                  meetingAi, meetingFiles, cloudMeetings, cloudMoms,
                  speakerMapper, transcriptFormatter, momFileLoader, apiKeys
src-tauri/src/
  commands.rs     Tauri commands (audio, file I/O, diagnostics)
  audio/          capture.rs (3-thread Windows audio), processor.rs
  detection/      meeting_detector.rs (Zoom/Teams/Webex process polling)
  meeting_server.rs  HTTP server on port 7734 (/meeting-detected, /launch)
  lib.rs, main.rs
```

---

## Key Data Flows

**Recording**: SetupModal → `speakerMapper.init()` → Deepgram WebSocket connect → `start_audio_capture` (CPAL threads) → `audio-chunk` events → Deepgram WebSocket → `addSegment()` in transcriptStore. Parallel: `useGeminiRepair` loop every 90s (fires only if ≥5 new segments and low-confidence segments exist).

**Stop recording**: Snapshot transcriptStore → `addMeeting()` → `saveMeetingFile()` (Tauri) → `saveMeetingToCloud()` (Supabase, debounced).

**MOM generation**: TranscriptPage "Generate MOM" → `momStore.setTranscript()` → MOMPage.
- Step 1 (Review & Generate): If `transcriptStore.isFullyRepaired && source === 'Current transcript'`, skips repair. Calls `detectMOMGaps` to extract title/date/time/mode/attendees/agenda from transcript. Then calls `streamGenerateMOM` with extracted metadata + LLM system+user message split. Repair and generation use separate models (`geminiRepairModel` / `geminiModel`). `stripTranscriptForLLM` strips decorative headers/footers before every LLM call. Meeting duration is calculated from `segments[last].timestamp - meetingStartTime` (in minutes) and passed as structured data. Status messages: "Repairing transcript..." → "Analyzing meeting metadata..." → streaming progress. Archives result, calls `setGeneratedMOM` → advances to preview.
- Step 2 (Add Context — optional): `GapChatInterface` for manual field overrides. Pre-gen fires on mount. Accessible via nav only. Gap analysis is now populated from Step 1's `detectMOMGaps` call.
- Step 3 (Preview & Export): Renders `generatedMOM` from store → editable preview. Amber banner shows `clarification_questions` and `low_confidence_items` from Gemini output when present. Export PDF/DOCX → save to `momArchiveStore`.

**Extension meeting detection**: Chrome extension → POST `http://127.0.0.1:7734/meeting-detected` → `meeting_server.rs` handler deduplicates by meeting ID (30s cooldown) → emits `extension-meeting-detected` → `App.tsx` listener → `MeetingDetectedModal`. `/launch` endpoint: `window.show() + set_focus()`.

---

## Zustand Stores

| Store | localStorage key | Persists |
|---|---|---|
| settingsStore | `mom-ai-settings` | all fields — includes `geminiModel` (generation), `geminiRepairModel` (repair), `groqModel` (generation), `groqRepairModel` (repair), `llmProvider`, `geminiApiKey`, `groqApiKey`, domain terms, audio settings |
| meetingStore | `mom-ai-meetings` | meetings[] (max 100) |
| transcriptStore | `mom-ai-transcript` | segments, attendees, speakerMap, summary |
| momStore | `fi-mom-workflow` | step, transcript, gapAnalysis, questions, chatHistory, generatedMOM |
| momArchiveStore | `fi-mom-generated-moms` | moms[] |
| momTemplateStore | `fi-mom-template` | selectedTemplateId |

`momStore` excludes `isProcessing`, `processingMessage`, `processingError`, `isGeneratingMOM`, `generationError` from persistence (transient UI state).

---

## Settings / Environment Variables

API keys are stored in `settingsStore` (localStorage) — UI-entered, not env vars for production. Env var fallbacks exist for dev:
- `VITE_GEMINI_API_KEY`, `VITE_DEEPGRAM_API_KEY` — dev fallback via `normalizeApiKeyInput()`
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — required to enable cloud sync
- `VITE_SUPABASE_MEETINGS_TABLE` (default: `mom_ai_meetings`), `VITE_SUPABASE_MOMS_TABLE` (default: `fi_generated_moms`)

Settings → AI tab has: LLM provider selector (Gemini/Groq), per-provider API key + generation model + repair model selectors, domain terms. Gemini defaults: generation `gemini-2.5-flash`, repair `gemini-2.5-flash-lite`. Groq defaults: generation `llama-3.3-70b-versatile`, repair `llama-3.1-8b-instant`.
Settings → Audio tab has: Deepgram key, confidence threshold, runtime diagnostics.

---

## Code Style & Conventions

- **TypeScript strict mode.** No `any` except where Gemini JSON responses are being normalized.
- **React**: functional components only, hooks for logic. No class components.
- **State**: all shared state in Zustand stores. No prop-drilling beyond 1 level.
- **Utils**: pure functions, no class instances, no side effects beyond explicit async calls.
- **Naming**: `camelCase` for functions/variables, `PascalCase` for components/types. Store files: `useXxxStore`. Hook files: `useXxx`.
- **Comments**: only when WHY is non-obvious. No JSDoc, no task-tracking comments.
- **Tailwind**: utility classes only, no CSS modules, no inline style objects.
- **Rust**: `match` over `unwrap()`. All new Tauri commands go in `commands.rs`. Audio code stays in `audio/`. Silent failures must emit a Tauri event — no `eprintln!` in production paths.
- **No test files exist.** No test framework configured. Manual QA only.

---

## Active Features & Status

| Feature | Status | Notes |
|---|---|---|
| Live transcription | ✅ Done | Deepgram Nova-3, diarization, en-IN default |
| Live Gemini repair | ✅ Done | Background 90s loop, ≥5 new segments gate |
| MOM 2-pass generation | ✅ Done | Repair → stream generate. Gap Q&A (Step 2) is optional "Add Context" nav step |
| PDF/DOCX export | ✅ Done | jsPDF + docx. Styled layout: 1.5cm margins, #1F4E79 section headers, 9pt font, 28/72% columns, alternating #F2F2F2/white rows, priority-colored serial cells in action items |
| Meeting history | ✅ Done | Full-text search across transcripts + MOMs |
| MOM archive | ✅ Done | Local + Supabase sync. Zustand persist version 2 with old-schema migration |
| Pre-meeting brief | ✅ Done | Gemini from pasted MOM/agenda |
| MOM templates | ✅ Done | Operation Team Doubts (default) + Client Review |
| File upload for MOM | ✅ Done | TXT/PDF/DOCX → MOM generation |
| Hybrid LLM (Gemini + Groq) | ✅ Done | `llmClient.ts` unified dispatch. Two-model split: lighter repair model + heavier generation model, both configurable per provider in Settings → AI. `modelOverride` in `LLMCallOptions` routes repair calls to lighter model. |
| Repair diff banner | ✅ Done | Green banner shows word-count diff, toggle original ↔ repaired |
| Chrome extension meeting detection | ✅ Done | HTTP server port 7734. `/meeting-detected` emits `extension-meeting-detected` event (30s dedup per meeting ID). `/launch` focuses app window. Frontend deduplicates dismissed meeting IDs in session. Deep link `fi-mom://launch` handled in `App.tsx` via `onOpenUrl` (cold-launch path). |
| Meeting Threads & Mindmap Canvas | ✅ Done | Interactive visual board to link meetings, drag nodes, manually link nodes, query thread-wide Gemini chat context, short titles, auto-layout, and hover context tooltips. |
| Multi-Modal Speaker Resolution | ✅ Done | Microphone channel separation (left) and system audio loopback (right). Local voice biometrics (ECAPA-TDNN ONNX), settings enrollment UI, Gemini repair correction, and extension WebRTC volume scraper. |
| Google Meet detection (process poll) | ❌ Removed | False-positive on any Chrome/Edge open; removed. Replaced by Chrome extension approach. |
| macOS audio | ⚠️ Partial | Mic only. WASAPI loopback is Windows-only. ScreenCaptureKit TODO in processor.rs. |
| Linux | ❌ Not supported | `get_running_processes()` returns empty on Linux |

---

## Known Bugs & Issues

1. **`runingSummary` typo** — `transcriptStore.ts` has `runingSummary` (missing second 'n'). Renaming requires updating all consumers (TranscriptPanel, meetingAi.ts, App.tsx). Not critical, just cosmetic.

2. **Meeting detector 5s poll** — `start_detection_loop` polls every 5 seconds and never stops, even after the app window is closed. No cleanup/cancellation mechanism. Low impact but wastes a thread.

3. **WebView2 bundling** — `tauri.conf.json` uses `embedBootstrapper` which requires internet on target machine during install. On offline machines, WebView2 may not install. Consider switching to `offlineInstaller` for distribution (increases installer size ~150MB).

4. **`upsertMeetings` `updatedAt` fallback** — Older meetings in localStorage predate the `updatedAt` field addition. They'll have `undefined` for `updatedAt` and the conflict resolution uses `createdAt` as fallback. Works correctly but worth noting if schema evolves.

5. **Deepgram `multi` language mode** — The settings allow `multi` (Hinglish/auto-detect) but Deepgram Nova-3 behavior with `language=multi` is not well-tested for Indian English. May degrade diarization accuracy.

---

## Next TODOs (Unimplemented / Planned)

- **MOM fields to add** — `prepared_by`, `distributed_to`, `document_ref` (MOM-2026-001), `attendees_absent`, `parking_lot` (deferred topics), `action_items[].status` (Open/Closed), `follow_up_from_last` (continuity across meetings).
- **Extension notification → launch app** — Chrome extension should call `chrome.notifications.create` with "Launch FI MOM" action button on meeting detect. Button click handler POSTs to `http://127.0.0.1:7734/launch`. Tauri `/launch` endpoint already implemented (`handle_launch` in `meeting_server.rs`: `window.show()` + `window.unminimize()` + `window.set_focus()`). Only extension-side notification UI needed.
- **API key security** — Keys stored in localStorage (plaintext). Next step: `tauri-plugin-keyring` to store in Windows Credential Manager. UI only needs a boolean "key saved" indicator.
- **Meeting 100-record cap warning** — Before truncating, check if unsynced meetings are about to be dropped; warn the user or force sync first.
- **macOS system audio** — `processor.rs` has `// TODO Phase 2: implement ScreenCaptureKit`. Blocked on Swift bridge or ScreenCaptureKit Rust bindings.
- **Analytics page** — Page stub exists (`AnalyticsPage.tsx`) but no content. Planned: meeting frequency, avg duration, top speakers, action item completion rate.
- **AI Insights page** — Nav item exists, routes to `PlaceholderPage`. Planned: cross-meeting insights, speaker trend analysis.
- **VTT/SRT file upload** — `momFileLoader.ts` — strip timestamps + WEBVTT header before passing to repair.

---

## Dev Commands

```bash
# Frontend + Tauri dev (run together)
npm run tauri dev

# Frontend only (browser preview)
npm run dev

# TypeScript check
npx tsc --noEmit

# Rust check (in src-tauri/)
cargo check

# Production build
npm run tauri build
```

Logs in production write to `Desktop/mom-ai-debug.log` (configured in `main.rs` via simplelog).

---

## Tauri Capabilities

`src-tauri/capabilities/default.json` grants: `core:default`, event listen/emit, window dragging, dialog save/open, `fs:allow-write-text-file`. No microphone capability declared — audio access goes through Rust CPAL directly (OS-level), not browser Web APIs.

---

## Supabase Schema

**`mom_ai_meetings`**: id, title, file_name, transcript_text, created_at, started_at, ended_at, duration_seconds, speakers[], summary{}, segments[], interim_text.

**`fi_generated_moms`**: id, title, meeting_date, mom_json{}, created_at, updated_at.
