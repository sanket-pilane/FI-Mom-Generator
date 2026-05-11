# FI MOM — Progress Tracker

Owner: Pritam@fristinetech.com | Dev: sanket-pilane  
Last updated: 2026-05-12

---

## Completed Features

| Feature | Notes |
|---|---|
| Tauri v2 app scaffold | React 19 + TypeScript + Vite 7, Windows target |
| 3-thread Windows audio capture | CPAL + WASAPI loopback (mic + loopback + mixer) |
| Live transcription | Deepgram Nova-3 WebSocket, diarization, `en-IN` default |
| Speaker mapping | `speakerMapper` resolves Speaker 0/1/2 → real names from setup |
| Live Gemini repair loop | Background 90s loop, fires only on ≥5 new segments with low-confidence flags |
| MOM 2-pass generation | Step 1: repair + stream generate → Step 3 Preview. Gap Q&A (Step 2) demoted to optional "Add Context" nav step |
| PDF export | jsPDF-based export from generated MOM |
| DOCX export | `docx` library export |
| Meeting history | Full list with full-text search across transcripts and MOMs |
| MOM archive | Local store + optional Supabase sync |
| Pre-meeting brief | Gemini generates 1-page brief from pasted prior MOM or agenda |
| MOM templates | "Operation Team Doubts" (default) + "Client Review" template |
| File upload → MOM | TXT / PDF / DOCX upload triggers MOM generation without live recording |
| Supabase cloud sync | Meetings + MOMs sync to `mom_ai_meetings` / `fi_generated_moms` tables |
| Meeting detection (process poll) | Zoom / Teams / Webex process polling every 5s via Rust |
| Chrome extension meeting detection | HTTP server port 7734. `/meeting-detected` with 30s dedup per meeting ID. `/launch` focuses app window. Frontend dismissal dedup via `useRef<Set<string>>`. |
| Settings UI | Tabbed: General, AI, Audio, Meeting, Integrations, Appearance |
| Theme support | Light / Dark / Purple Pro |
| Runtime diagnostics | WebView2, microphone, output device check from Settings → Audio |
| Domain terms | User-entered terms passed to Deepgram keyword boosting + Gemini repair context |
| Multilingual / Hinglish support | `language=multi` mode: Deepgram `detect_language`, per-segment language tag, Hinglish-aware repair prompt, Hinglish-aware MOM generation — toggled from Settings → General → Language |
| Hybrid LLM provider support | `src/utils/llmClient.ts` — unified `callLLM`/`streamLLM`/`isLLMConfigured`. Supports Gemini (Google) and Groq. Provider selected in Settings → AI. Both keys can be pre-configured. |

---

## Known Bugs (Open)

| # | Bug | Impact |
|---|---|---|
| 1 | `runingSummary` typo in `transcriptStore.ts` — missing second 'n' | Cosmetic only; all consumers use it consistently |
| 2 | ~~`momAi.parseJson` throws uncaught on malformed Gemini response~~ | **Fixed** — `parseJson` now tries 4 strategies including `repairTruncatedJson`. `responseSchema` removed (was causing blank output). System/user message split improves model instruction-following. |
| 7 | `GapChatInterface` pre-gen fires with empty metadata when user navigates to "Add Context" step via fast path | Pre-gen fires correctly; Gemini extracts metadata from transcript directly — low impact |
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
| MOM quality gate — transcript scoring | High | Port `transcript-analysis.js` concept: local quality check before any AI call (word count, inaudible ratio, incomplete flow) — prevents garbage MOM runs |
| Executive summary + `risks_and_concerns` fields | High | Add to MOM JSON schema + prompt + preview + exports. Single Gemini field addition. |
| MOM report styling fixes | High | DOCX: title above table, footer page numbers, font size (24pt headers), label col 22%, action priority color. PDF: prominent title header, priority colors (High=red/Medium=amber/Low=green), page header on each page |
| MOM additional fields | Medium | `prepared_by`, `distributed_to`, `document_ref`, `attendees_absent`, `parking_lot`, `action_items[].status`, `follow_up_from_last` — add to schema, prompt, preview, exports |
| Google Meet detection replacement | Medium | Options: user-triggered "I'm in a meeting" button, Win32 `EnumWindows` title inspection, or audio-activity gate |
| API key security — Windows Credential Manager | Medium | `tauri-plugin-keyring`; UI shows boolean "key saved" indicator only |
| `momAi.ts` error UX | Medium | Retry button + clearer error message in `TranscriptReview` for repair/generation failures |
| Flexible action item grouping | Medium | Replace binary `actionItemsVendor`/`actionItemsClient` with `group` field — supports 3+ party meetings |
| VTT/SRT file upload | Low | Add to `momFileLoader.ts` — strip timestamps + WEBVTT header before passing to repair |
| Extension OS notification → launch app | Medium | `chrome.notifications.create` with "Launch FI MOM" button on meeting detect. Button click → POST `/launch`. Tauri `/launch` already done. Only extension notification UI + click handler needed. |
| Meeting 100-record cap warning | Low | Warn before truncating if unsynced meetings are about to be dropped |
| Analytics page | Low | `AnalyticsPage.tsx` stub exists — meeting frequency, avg duration, top speakers, action item completion |
| AI Insights page | Low | Nav item exists, routes to `PlaceholderPage` — cross-meeting insights, speaker trend analysis |
| macOS system audio | Backlog | `processor.rs` has `// TODO Phase 2: implement ScreenCaptureKit`; blocked on Swift bridge |
| Offline WebView2 installer | Backlog | Switch `tauri.conf.json` to `offlineInstaller` for distribution to machines without internet access |

---

## Session Log

### 2026-05-12 (Deep link cold-launch + MOM generation metadata/gap fixes)

**Deep link cold-launch** (`App.tsx`):
- Installed `@tauri-apps/plugin-deep-link` npm package (was already in Cargo.toml/tauri.conf.json/capabilities).
- Registered `onOpenUrl` handler inside the existing Tauri listeners `useEffect`. When extension cold-launches app via `fi-mom://launch`, app starts, handler fires, then extension's retry alarm POSTs `/meeting-detected` once server is up → modal appears via existing flow. Full launch-from-cold path complete.

**MOM generation — agenda + metadata missing** (`TranscriptReview.tsx`, `momStore.ts`):
- **Root cause**: Fast path called `streamGenerateMOM` with `agenda: []` and all blank metadata (`meetingTitle: ''` etc.) — relying entirely on Gemini to extract from transcript in one pass. Extraction was unreliable, especially for agenda items.
- **Fix**: Run `detectMOMGaps(repairedTranscript)` between repair and generation. Passes extracted `meetingTitle`, `meetingDate`, `meetingTime`, `mode`, `meetingRecording`, `attendees`, `agenda` to `streamGenerateMOM`. Status bar now shows "Analyzing meeting metadata..." during this step (~2-3s added for much better accuracy).
- **Attendees merge**: `attendees.length > 0 ? attendees : gapAnalysis.attendees` — live recording uses setup attendees; file upload falls back to transcript-extracted attendees.
- **`setRepairedAndSkipGaps`**: Updated signature to accept optional `detectedGaps?: GapAnalysis`. Gap analysis now stored in store from fast path, so "Add Context" step is populated if user navigates there.

**MOM preview — clarification questions + low confidence** (`MOMPreview.tsx`):
- Added amber banner at bottom of preview showing `clarification_questions` (model's unanswered questions) and `low_confidence_items` (model's uncertain items) when present.
- Instructs user to navigate to "Add Context" to answer. Previously these were generated but never shown.

### 2026-05-11 (Extension meeting detection dedup fix)
- **Bug**: Chrome extension polls `/meeting-detected` every few seconds → Rust emitted event on every POST → `setExtensionMeeting` set state → `MeetingDetectedModal` reappeared after every dismiss → felt like app "reloading".
- **Fix 1 — Rust server dedup** (`meeting_server.rs`): Replaced bare `(AppHandle, Router)` pattern with `ServerState { app, seen: Arc<Mutex<HashMap<String, Instant>>> }`. Handler checks if same `meeting_id` seen within 30s → returns `200 OK` silently, no emit, no log. Stale entries purged each request. Log fires once per 30s per unique meeting ID.
- **Fix 2 — Frontend dedup** (`App.tsx`): Added `dismissedMeetingIds = useRef<Set<string>>(new Set())`. Event listener skips `setExtensionMeeting` if `meetingId` already in set. Both `onDismiss` and `onStart` add `meetingId` to set — dismissed meetings never repopup in session.
- **Also in `meeting_server.rs`** (linter applied): `meeting_id: Option<String>` + `tab_id: Option<u32>` (extension sends null before URL parse completes). Added `/launch` route → `handle_launch` calls `window.show() + unminimize() + set_focus()` — foundation for "extension notification → launch app" feature.

### 2026-05-11 (MOM generation overhaul — blank MOM fix, JSON robustness, schema migration)

**Root causes fixed:**
1. **Blank MOM** — `responseSchema: MOM_JSON_SCHEMA` passed to Gemini caused empty output when model couldn't satisfy strict enum constraints. Removed entirely. `jsonMode: true` (sets `responseMimeType: application/json`) is sufficient.
2. **System/user message split** — All LLM calls were one huge prompt. Gemini and Groq both perform better with instructions in system role and data in user message.
3. **Old-schema localStorage crash** — `MOMPreview` accessed `generatedMOM.metadata.title` but old persisted MOMs had flat schema (`meetingTitle`, `pointsDiscussed`, etc.) → crash on load.

**Changes:**
- **`llmClient.ts`**: Added `systemInstruction?: string` to `LLMCallOptions`. Gemini: sends as `system_instruction: { parts: [{ text }] }`. Groq: prepends `{ role: 'system', content }` to messages array. Both streaming and non-streaming paths updated.
- **`momPrompts.ts`**: Split `buildMOMGenerationPrompt` into `buildMOMGenerationSystemPrompt(data)` + `buildMOMGenerationUserPrompt(data)`. System prompt contains: who the model is, accuracy rules, never-invent rules, language mode, template guidance. User prompt: meeting context + transcript + JSON structure. Legacy `buildMOMGenerationPrompt` kept as combined fallback.
- **`momAi.ts`**: Removed `MOM_JSON_SCHEMA` constant and `jsonSchema` option from both `generateFinalMOM` and `streamGenerateMOM`. Both now use `systemInstruction` from `buildMOMGenerationSystemPrompt`. `parseJson` rewritten with 4-strategy fallback: direct parse → strip markdown → extract `{first...last}` slice → `repairTruncatedJson` (closes unclosed braces/arrays for token-limit truncation). Better error messages in catch blocks: "MOM generation failed: ..." prefix.
- **`momStore.ts`**: Added `version: 2` + `migrate` to persist config. Migration converts old-schema `generatedMOM` (flat `meetingTitle`/`pointsDiscussed`/`actionItemsVendor`) to new `metadata`/`key_discussions`/`action_items` schema on load. `migrateOldMOMSchema` + `migrateOldPriority` helpers added at bottom of file.
- **`momArchiveStore.ts`**: Same `version: 2` + `migrate` — maps over every record in `moms[]`, converts old-schema `mom` objects in place.
- **`MOMPreview.tsx`**: Added `!generatedMOM.metadata` guard after existing `!generatedMOM` check. Shows "MOM format outdated, please regenerate" instead of crashing. Catches edge case where migration didn't run (e.g., corrupted entry).
- **`SettingsPage.tsx`**: Fixed datalist `id="gemini-models\n                "` whitespace bug → `id="gemini-models"`. Was breaking Gemini model autocomplete.

### 2026-05-12 (Hybrid LLM provider architecture)
- **New**: `src/utils/llmClient.ts` — unified LLM dispatch layer. Exports `callLLM`, `streamLLM`, `isLLMConfigured`. Both Gemini and Groq paths share the same interface.
  - Gemini path: `generateContent` / `streamGenerateContent?alt=sse`. Supports `responseSchema` for JSON mode.
  - Groq path: `https://api.groq.com/openai/v1/chat/completions`. OpenAI-compatible API. `response_format: { type: 'json_object' }` for JSON mode. SSE via `stream: true`.
  - Old WebView2 fallback: if `response.body` null, falls back to non-streaming.
- **settingsStore**: added `llmProvider: LLMProvider` (default `'gemini'`), `groqApiKey: string`, `groqModel: string` (default `'llama-3.3-70b-versatile'`). Exported `type LLMProvider = 'gemini' | 'groq'`.
- **All AI call sites migrated** to `callLLM`/`streamLLM`: `momAi.ts`, `meetingAi.ts`, `useGeminiRepair.ts`.
  - Removed private `callGemini` functions from both util files. Removed `parseGeminiSseText` from `meetingAi.ts`.
  - `MOMContext` interface: removed `geminiApiKey` field (llmClient reads from store). `TranscriptReview.tsx` updated to match.
  - `GapChatInterface.tsx`: pre-gen mount guard changed from `!geminiApiKey.trim()` to `!isLLMConfigured()` — fixes Groq path not triggering pre-gen.
- **Settings → AI tab**: AI Provider selector at top, Groq section (key + model datalist), both provider sections always visible for easy switching.

### 2026-05-12 (MOM generation — 2-pass fast path + repair diff banner)
- **Root cause**: MOM generation required 4 sequential/parallel Gemini passes: repair → gap detect → batch field lookups → generate. Total latency 20–35s even after prior optimizations.
- **Fix — Collapse to 2 passes** (`TranscriptReview.tsx`, `momStore.ts`):
  - `TranscriptReview` now handles full MOM pipeline: repair (skip if `isFullyRepaired`) → `streamGenerateMOM` directly → archive + cloud sync → `setGeneratedMOM`.
  - Gap detection + batch field lookup passes eliminated from primary flow. Gemini extracts all metadata directly from transcript in the single generation call.
  - Added `setRepairedAndSkipGaps` action to `momStore`: stamps repaired transcript, seeds empty `gapAnalysis`, sets `chatComplete: true`, unlocks gaps nav step.
  - `GapChatInterface` (Step 2 — "Add Context") remains accessible via nav for users who want to override fields manually. Pre-gen still fires on mount if user navigates there.
  - **Net latency**: live recording → MOM ~5–8s total. File upload → MOM ~10–15s.
- **Repair diff banner** (`TranscriptReview.tsx`):
  - After repair completes, green banner shows `"AI corrected ~N words — showing repaired version"`.
  - Toggle button switches transcript display between original and repaired in-place (`showOriginal` state).
  - `countWordDiff` utility: frequency-map word diff, counts words in repaired not present in original.
  - Banner only shows when `originalTranscriptText !== transcriptText` (hidden when repair skipped).
- **Step labels updated** (`MOMPage.tsx`): "Review Transcript" → "Review & Generate", "Fill Gaps" → "Add Context", "Generate & Export" → "Preview & Export".

### 2026-05-12 (MOM output quality fixes)
- **Duplicate "Outcome:" in Points Discussed**:
  - Root cause: Gemini embeds `"Outcome: X"` text inside `discussion` field despite schema having separate `outcome` field. Export/preview then appended `Outcome: ${p.outcome}` again → duplicate.
  - Fix (`momAi.ts` `normalizeGeneratedMOM`): regex strips `"Outcome: ..."` from end of `discussion`, extracts to `outcome` field if `outcome` was empty.
  - Fix (`momPrompts.ts`): added `CRITICAL` rule — "Do NOT include 'Outcome:' text inside the discussion field — that belongs in the separate outcome field ONLY".
- **Empty section headers showing** (`MOMPreview.tsx`, `momFormatter.ts`):
  - "Decisions" section only renders when `decisions.length > 0`.
  - `ActionSection` component returns `null` when `items` is empty.
  - `formatMOMAsText`: Decisions + action item blocks only appended when non-empty.
- **Empty "Outcome:" label** (`MOMPreview.tsx`): outcome textarea conditionally rendered only when `point.outcome` is truthy.
- **"Next Meeting Date: null" literal** (`momAi.ts`): `nullableString` now filters `text.toLowerCase() === 'null'` → returns `null` instead of string `"null"`.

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
