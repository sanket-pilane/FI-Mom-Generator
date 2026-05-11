# FI MOM — Progress Tracker

Owner: Pritam@fristinetech.com | Dev: sanket-pilane  
Last updated: 2026-05-08

---

## Completed Features

| Feature | Notes |
|---|---|
| Tauri v2 app scaffold | React 19 + TypeScript + Vite 7, Windows target |
| 3-thread Windows audio capture | CPAL + WASAPI loopback (mic + loopback + mixer) |
| Live transcription | Deepgram Nova-3 WebSocket, diarization, `en-IN` default |
| Speaker mapping | `speakerMapper` resolves Speaker 0/1/2 → real names from setup |
| Live Gemini repair loop | Background 90s loop, fires only on ≥5 new segments with low-confidence flags |
| MOM 3-step workflow | Step 1 Transcript Review → Step 2 Gap Q&A → Step 3 Preview + export |
| PDF export | jsPDF-based export from generated MOM |
| DOCX export | `docx` library export |
| Meeting history | Full list with full-text search across transcripts and MOMs |
| MOM archive | Local store + optional Supabase sync |
| Pre-meeting brief | Gemini generates 1-page brief from pasted prior MOM or agenda |
| MOM templates | "Operation Team Doubts" (default) + "Client Review" template |
| File upload → MOM | TXT / PDF / DOCX upload triggers MOM generation without live recording |
| Supabase cloud sync | Meetings + MOMs sync to `mom_ai_meetings` / `fi_generated_moms` tables |
| Meeting detection | Zoom / Teams / Webex process polling every 5s via Rust |
| Settings UI | Tabbed: General, AI, Audio, Meeting, Integrations, Appearance |
| Theme support | Light / Dark / Purple Pro |
| Runtime diagnostics | WebView2, microphone, output device check from Settings → Audio |
| Domain terms | User-entered terms passed to Deepgram keyword boosting + Gemini repair context |
| Multilingual / Hinglish support | `language=multi` mode: Deepgram `detect_language`, per-segment language tag, Hinglish-aware repair prompt, Hinglish-aware MOM generation — toggled from Settings → General → Language |

---

## Known Bugs (Open)

| # | Bug | Impact |
|---|---|---|
| 1 | `runingSummary` typo in `transcriptStore.ts` — missing second 'n' | Cosmetic only; all consumers use it consistently |
| 2 | ~~`momAi.parseJson` throws uncaught on malformed Gemini response~~ | **Fixed** — `generateFinalMOM` uses Gemini JSON mode (`responseMimeType` + `responseSchema`). `streamGenerateMOM` has `parseJson` fallback. |
| 3 | `start_detection_loop` polls every 5s and never stops after window close | Wastes a thread; low user impact |
| 4 | `tauri.conf.json` uses `embedBootstrapper` — requires internet on target machine for WebView2 install | Fails silently on offline machines |
| 5 | Older meetings in localStorage predate `updatedAt` field — fallback to `createdAt` in `upsertMeetings` | Works correctly; worth noting if schema evolves |
| 6 | Deepgram `language=multi` diarization accuracy not well-tested | May degrade speaker attribution in Hinglish mode |

---

## Removed Features

| Feature | Reason |
|---|---|
| Google Meet detection | False-positives on any open Chrome/Edge tab; removed. No replacement yet. |

---

## Planned / In Progress

| Feature | Priority | Notes |
|---|---|---|
| Google Meet detection replacement | Medium | Options: user-triggered "I'm in a meeting" button, Win32 `EnumWindows` title inspection, or audio-activity gate |
| API key security — Windows Credential Manager | Medium | `tauri-plugin-keyring`; UI shows boolean "key saved" indicator only |
| `momAi.ts` error UX | Medium | Wrap `parseJson` + `callGemini` with retry button and user-visible error in `MOMPage` |
| Meeting 100-record cap warning | Low | Warn before truncating if unsynced meetings are about to be dropped |
| Analytics page | Low | `AnalyticsPage.tsx` stub exists — meeting frequency, avg duration, top speakers, action item completion |
| AI Insights page | Low | Nav item exists, routes to `PlaceholderPage` — cross-meeting insights, speaker trend analysis |
| macOS system audio | Backlog | `processor.rs` has `// TODO Phase 2: implement ScreenCaptureKit`; blocked on Swift bridge |
| Offline WebView2 installer | Backlog | Switch `tauri.conf.json` to `offlineInstaller` for distribution to machines without internet access |

---

## Session Log

### 2026-05-11 (MOM generation — streaming + background pre-gen)
- **Root cause**: "Generate MOM" button still blocked user for 8–15s waiting on a full Gemini call after Step 2 questions were answered.
- **Fix 1 — Background pre-generation** (`GapChatInterface.tsx`):
  - Added `preGenRef` / `preGenResult` refs. On component mount, `generateFinalMOM` fires immediately in background using auto-resolved question data already available from `completeLayerOne`.
  - 3-path logic on "Generate MOM" click:
    1. Pre-gen done + no new manual answers → **instant** (use cached result)
    2. Pre-gen still running + no new manual answers → `await` remainder (user spent time answering = shorter remaining wait)
    3. User added manual answers → `streamGenerateMOM` with live progress messages
  - Detection of "new manual answers": `q.answer && !q.skipped && !q.resolvedFromTranscript`
  - Pre-gen failure (Gemini error) clears `preGenRef` → falls through to streaming path cleanly.
- **Fix 2 — Streaming with live progress** (`momAi.ts`):
  - Added `streamGenerateMOM(data, geminiApiKey, onProgress)`: hits `streamGenerateContent?alt=sse`, reads SSE chunks via `response.body.getReader()`, accumulates partial JSON, calls `onProgress` after each chunk.
  - Added `detectStreamProgress(buffer)`: scans accumulated JSON for key names (`"attendees"`, `"pointsDiscussed"`, `"decisions"`, `"actionItemsVendor"`, `"actionItemsClient"`, `"nextMeetingDate"`) → maps to human-readable stage labels shown in UI.
  - Fallback: if `response.body` unavailable (older WebView2), calls `generateFinalMOM` (non-streaming).
  - Parse: `JSON.parse(accumulatedJson)` with `parseJson` fallback for edge cases.
- **UI change** (`GapChatInterface.tsx`): streaming progress message shown above "Generate MOM" button while generating; spinner shown only when no progress message available.
- **Net UX improvement**: common case (all fields auto-resolved) → button click = instant MOM. Manual-answer case → user sees step-by-step progress instead of blank spinner.

### 2026-05-08 (MOM gap-detection latency — parallel field lookups + skip-repair)
- **Root cause analysis**: MOM Step 1 → Step 2 had two compounding latency sources:
  1. `GapChatInterface` called `lookupGapFieldInTranscript` one-by-one per question via a `useEffect` chain — N sequential Gemini calls (8–10 questions × 1–3s each = 8–24s wasted).
  2. `repairTranscriptForMOM` in Step 1 was redundant for live recordings already processed by `finalizeRepair` on stop.
- **Fix 1 — Parallel batch lookup** (`momAi.ts`, `TranscriptReview.tsx`, `GapChatInterface.tsx`):
  - Added `batchLookupGapFields` in `momAi.ts`: pre-truncates transcript once, runs all field lookups concurrently via `Promise.allSettled`, returns `Record<string, string>` keyed by question id.
  - Refactored `lookupGapFieldInTranscript` to delegate to internal `lookupFieldInText` (avoids double truncation in batch path).
  - `TranscriptReview.handleProceed` now calls `buildQuestionsFromGaps` + `batchLookupGapFields` after gap detection, passes `autoResolved` to `completeLayerOne`.
  - `GapChatInterface` useEffect chain removed entirely — questions arrive pre-resolved; component only asks user for remaining unanswered ones.
  - "Checking transcript once more..." spinner removed (no longer needed).
- **Fix 2 — Skip redundant repair** (`transcriptStore.ts`, `App.tsx`, `TranscriptReview.tsx`):
  - Added `isFullyRepaired: boolean` to `transcriptStore` (not persisted; reset in `clearAll`).
  - `App.tsx::handleStopRecording` sets `isFullyRepaired=true` after `finalizeRepair` succeeds.
  - `TranscriptReview.handleProceed` skips `repairTranscriptForMOM` when `isFullyRepaired && transcriptSource === 'Current transcript'`. File uploads always go through repair.
- **Store changes** (`momStore.ts`):
  - Exported `buildQuestionsFromGaps` (needed by `TranscriptReview`).
  - `completeLayerOne` now accepts optional `autoResolved?: Record<string, string>` — pre-stamps resolved answers onto questions, sets `currentQuestionIndex` to first unanswered, updates greeting to show unanswered count only.
- **Net latency saving**: Live recording → MOM: ~20–28s faster (repair skip + parallel lookups). File upload → MOM: ~15–20s faster (parallel lookups only).

### 2026-05-08 (MOM generator accuracy + exact reference format)
- **PDF export redesigned** to match reference exactly (`momExport.ts` full rewrite):
  - Document starts with "Meeting Details" blue bar — no standalone title above
  - Details table: "Meeting date and time" (combined), "Meeting Recording" row added, "Meeting attendees" label with "Attendees: " value prefix
  - Points Discussed: two-column autoTable (bold topic | discussion + `\nOutcome:` in same cell)
  - Decisions embedded as final row of Points Discussed table — no separate blue section header
  - Action items: 2-column (serial | task + `\nOwner:` + `\nPriority:` all in right cell) — was 4-column
- **DOCX export redesigned** — single unified Table matching the same structure as PDF; header rows use `shading: {fill: '1A58A1'}` and `columnSpan: 2`
- **MOM generation prompt improved** (`momPrompts.ts`):
  - Outcomes must be concrete statements — "Pending further discussion" for unresolved points, never inferred
  - Joint ownership format enforced: "David/Prakesh" (slash notation)
  - Decision attribution clarified: vendor vs. client owner distinction
  - Attendee role preservation explicit: "Client/Project Lead", "Vendor/Dev Team" etc.
  - Removed "infer from context" instruction that was causing vague outputs
- **JSON schema enforcement** (`momAi.ts`): `generateFinalMOM` now uses Gemini `responseMimeType: application/json` + `responseSchema` — guarantees valid JSON output. Fixes Known Bug #2 (malformed Gemini response crashing MOM step). Fallback to `parseJson` for older models.

### 2026-05-08 (post-stop final repair pass)
- Added `finalizeRepair` to `useGeminiRepair` — runs after meeting stop, processes any segments the live loop didn't get to.
  - English mode: targets segments with `isRepaired === false`
  - Hinglish mode: targets unrepaired **OR** segments still containing Devanagari (script regex check)
  - Sequential 40-segment chunks with 8K output tokens per call — scales to 1000+ segment meetings without context overflow
  - Reuses the same prompt builder as the live loop, so behavior is consistent
  - Returns `{ processed, chunks }` for telemetry / progress UI
- Wired into `App.tsx::handleStopRecording`:
  - New flow: stop streams → flip recording UI off → run finalize → snapshot → save meeting + sync cloud
  - Meeting record is saved with the fully repaired transcript (no need to re-save after)
  - `repairStatus: 'repairing'` shown during finalize so user sees the AI cleanup state
  - Try/catch around finalize so a Gemini failure never blocks the meeting save

### 2026-05-08 (later — production hardening of Hinglish flow)
- Fixed Deepgram 400 — `language=multi` is not a valid Deepgram code. Mapped multi → `language=hi` (Nova-3 Hindi model handles Hindi-English code-switching natively).
- Fixed silent repair-loop disable bug — `useGeminiRepair` was comparing `getLastNSeconds(90).length` against the historical total segment count. After ~3 minutes of recording the diff went negative and the repair never fired again. Now uses total count for the gate.
- Reversed the Hinglish prompt direction across `useGeminiRepair` and `momPrompts.transcriptRepair` — now translates Hindi → English instead of preserving Hindi. Final transcript and MOM are both English.
- Dropped the `lowConfidence` gate in multi mode — Nova-3 Hindi returns high-confidence Devanagari, so the gate kept the transcript stuck in Hindi. Multi mode now always runs the repair (translation is mandatory).
- Faster repair cadence in multi mode — 30s loop interval and 3-segment threshold (vs 90s / 5 for English-only). User sees English ~3× faster.
- Added `inFlightRef` guard so two repair runs cannot overlap if Gemini stalls.
- Made line-count mismatch tolerant — applies `min(lines, segments)` instead of dropping the whole batch when Gemini returns one fewer line.
- Debounced `transcriptStore` localStorage writes — custom `StateStorage` adapter coalesces rapid writes (Deepgram interim updates 5–10×/sec) into one 1s write. `beforeunload` and `pagehide` flush pending writes so no data is lost on close.
- `TranscriptPanel` now uses per-field selectors and split `interimText` into its own `<InterimDisplay />` — interim updates no longer re-render the entire segment list.
- `SpeakerBubble` wrapped in `React.memo` with shallow segment-field comparison — list updates no longer re-render every bubble.

### 2026-05-08
- Implemented multilingual / Hinglish support across all layers:
  - `useDeepgram`: `detect_language=true` added when `language=multi`; `detectedLanguage` parsed per utterance and stored on `TranscriptSegment`
  - `useGeminiRepair`: `languageMode` param added; repair prompt switches between "preserve Hindi as-is" vs "normalize to English" based on mode
  - `momPrompts.transcriptRepair`: language-mode-aware rules
  - `buildMOMGenerationPrompt`: Hinglish note injected when `languageMode=multi` — outputs English MOM while understanding Hindi input
  - `momAi`: reads `language` from `settingsStore` and threads it into both repair and generation prompts
  - Activation: Settings → General → Language → "Hinglish / Auto-detect"
