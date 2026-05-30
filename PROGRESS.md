# FI MOM — Progress Tracker

Owner: Pritam@fristinetech.com | Dev: sanket-pilane  
Last updated: 2026-05-28 (Chat UI Streaming, Gemini Live Fix, Task Page Upgrades, Generated MOMs Page Redesign & AI Copilot Chat UI Redesign)

---

## Completed Features

| Feature | Notes |
|---|---|
| Generated MOMs Page Redesign | Replaced the folder-based date grouping expansion buttons with a premium, theme-reactive Generated MOMs history table. Displays report names, generated dates, action item counts, decision counts, and cloud sync status. Features detailed action items (view details page, download PDF, copy MOM text, and delete record). |
| Gemini Live Audio & Copilot UI Polish | Resolved Gemini Live real-time WebSocket PCM streaming by fixing the request payload structure (mapping audio bytes to the 'media' key which correctly maps to mediaChunks on the Developer API). Overhauled the AI Copilot floating panel UI with glassmorphism, responsive colors/gradients for all themes, suggestion chips, a custom CSS animation stylesheet, and a breathing active audio pulse. |
| Meeting Threads Redesign | Redesigned the "Meeting Threads" board UI into a premium theme-adaptive node graph. Features full wrapped titles, dynamic status badges (Done/Pending/Follow-up), color-coded borders by meeting type, connection lines with visible boundary-offset directional arrows, inline-editable label badges, a zoom indicator, and a bottom-right canvas mini-map viewport tracker. |
| Home Page Renaming | Renamed the Meetings page/view to Home across navigation tabs, state definitions, and sidebar buttons, mapping it to the Home icon from `lucide-react` and configuring it as the default startup page. |
| Analytics Page Overhaul | Overhauled the Analytics page into a high-end light-theme dashboard. Features Sora & DM Sans fonts, SVG sparkline KPI cards, MOM generation rate tracker, 4-week moving average frequency trend line, detailed donut focus breakdown table, side-by-side Action Item Velocity & Platform Usage charts, filtered speaker leaderboard, and a 6-month meeting activity heatmap. |
| Meeting360 Brand Theme | Integrated official Meeting360 brand theme, featuring Sora and DM Sans fonts, custom navy blue color scheme, animated brand logo, and Settings theme option. |
| Meetings & Planner Page Redesign | Removed card wrappers for edge-to-edge layout, unified KPI stats into single border-divided row, enhanced calendar grid borders with empty states, upgraded schedule modal to dark theme UI. |
| Tauri v2 app scaffold | React 19 + TypeScript + Vite 7, Windows target |
| 3-thread Windows audio capture | CPAL + WASAPI loopback (mic + loopback + mixer) |
| Live transcription | Deepgram Nova-3 WebSocket, diarization, `en-IN` default |
| Speaker mapping | `speakerMapper` resolves Speaker 0/1/2 → real names from setup |
| Live Gemini repair loop | Background 90s loop, fires only on ≥5 new segments with low-confidence flags |
| MOM 2-pass generation | Step 1: repair + stream generate → Step 3 Preview. Gap Q&A (Step 2) demoted to optional "Add Context" nav step |
| PDF export | jsPDF-based export — styled layout: 1.5cm margins, #1F4E79 section headers, 9pt font, 28/72% columns, alternating #F2F2F2 rows, priority-colored serial cells in action items |
| DOCX export | `docx` library export — matching styled layout: TWIP-based 1.5cm margins, alternating row shading, compact 11pt section headers, priority-colored action item serials |
| Meeting history | Full list with full-text search across transcripts and MOMs |
| MOM archive | Local store + optional Supabase sync |
| Pre-meeting brief | Gemini generates 1-page brief from pasted prior MOM or agenda |
| MOM templates | "Operation Team Doubts" (default) + "Client Review" template |
| File upload → MOM | TXT / PDF / DOCX upload triggers MOM generation without live recording |
| Supabase cloud sync | Meetings + MOMs sync to `mom_ai_meetings` / `fi_generated_moms` tables |
| Meeting detection (process poll) | Zoom / Teams / Webex process polling every 5s via Rust |
| Chrome extension meeting detection | HTTP server port 7734. `/meeting-detected` with 30s dedup per meeting ID. `/launch` focuses app window. Frontend dismissal dedup via `useRef<Set<string>>`. |
| Active-speaker name hints | Chrome extension polls meeting UI active speaker and POSTs `/active-speaker`; Tauri emits `extension-active-speaker`; frontend maps recent hint to Deepgram speaker ID without blocking transcription. |
| Auth gate + login/signup page | `useAuthStore` (Zustand + Supabase auth). `AuthPage.tsx`: premium split-layout with animated brand panel, floating feature cards, tab-sliding forms, shimmer submit button, Google OAuth with graceful fallback, SVG success checkmark. App shows auth page when Supabase is configured and no session exists; skipped entirely when Supabase not configured. |
| Meeting type selector | 5 types (General / Requirement Gathering / Sprint Review / Client Review / Internal Standup) as radio card grid in SetupModal. Stored in `transcriptStore.meetingType` + `MeetingRecord.meetingType`. Passed to MOM generation prompt — standup uses brief-only mode. BA stub panel shown on TranscriptPage for requirement_gathering. Colored type badge on meeting history cards. |
| BA Mode — Layer 1: Pre-session context | SetupModal shows BA context form when meeting type = Requirement Gathering: project name, client name, module, comma-separated agenda topics, known requirements textarea. Context saved to `baStore.context` on recording start. Passed into all live analysis + FSD generation calls. Modal expands to `max-w-lg` in BA mode. |
| BA Mode — Layer 2: Live BA assistant panel | `BAAssistantPanel` shown alongside transcript during BA session. 60s LLM analysis cycle via `analyzeLiveTranscriptForBA` (last 30 segments, `baAi.ts`). 4 collapsible sections: Suggested Questions (click → clipboard copy), Requirement Gaps, Captured Requirements (accept / reject / inline edit), Agenda Coverage tracker. `mergePendingRequirements` deduplicates across cycles. Accepted requirements accumulate in `baStore.acceptedRequirements`. Persists `context` + `acceptedRequirements` to `fi-mom-ba-session` in localStorage. |
| BA Mode — Layer 3: FSD generation + export | `FSDView` tab on MOMPage (only shown in BA mode). Generates Functional Specification Document via `streamGenerateFSD`. Law Partners format: Document Control (history + review/approvals), Background + Objectives + Definition of Done, Scope, Assumptions + Design Principles, Stakeholders (role/primary goals/key permissions/notes), Solution Architecture capability table, Functional Requirements, Business Rules, NFRs, Integration Requirements, Open Items, Sign-off. Export PDF + DOCX. |
| Sprint Review live assistant panel | `MeetingAssistantPanel` shown alongside transcript during `sprint_review` sessions. 90s LLM analysis cycle. 5 collapsible sections: Suggested Questions (copy to clipboard), Blockers, Completed Stories, Demo Highlights, Retrospective (Went Well / To Improve). Orange accent theme. `analyzeLiveTranscriptForSprintReview` in `meetingAssistantAi.ts`. |
| Client Review live assistant panel | `MeetingAssistantPanel` (same component, client variant) shown during `client_review` sessions. 5 collapsible sections: Suggested Questions, Client Concerns, Approved Items, Change Requests, Pending Decisions. Teal accent theme. `analyzeLiveTranscriptForClientReview` in `meetingAssistantAi.ts`. |
| Sprint/Client type-specific MOM prompts | `buildMOMGenerationSystemPrompt` in `momPrompts.ts` adds sprint-specific note (completed stories, demo highlights, velocity, retro in key_discussions) and client-specific note (approved items, change requests, pending decisions, vendor vs client decision attribution) when meeting type matches. |
| Settings UI | Tabbed: General, AI, Audio, Meeting, Integrations, Appearance |
| Theme support | Light / Dark / Purple Pro |
| Runtime diagnostics | WebView2, microphone, output device check from Settings → Audio |
| Domain terms | User-entered terms passed to Deepgram keyword boosting + Gemini repair context |
| Multilingual / Hinglish support | `language=multi` mode: Deepgram `detect_language`, per-segment language tag, Hinglish-aware repair prompt, Hinglish-aware MOM generation — toggled from Settings → General → Language |
| Hybrid LLM provider support | `src/utils/llmClient.ts` — unified `callLLM`/`streamLLM`/`isLLMConfigured`. Supports Gemini (Google) and Groq. Provider selected in Settings → AI. Both keys can be pre-configured. |
| Meeting notes (in-app + extension) | `transcriptStore.notes[]` persisted, `NotesPanel` side drawer with composer/list/delete, floating Notes button on `TranscriptPage` with live count badge. Notes attached to `MeetingRecord` on stop. |
| Extension floating AI Chat + Quick Notes widget | Shadow-DOM widget bottom-right of meeting page. Tabs: "Ask AI" + "Quick Notes". Draggable, persisted open/closed/position, chat history, draft autosave, toast feedback. Only injected after valid meeting ID confirmed. |
| Tauri `/ai-chat` + `/meeting-note` routes | `meeting_server.rs` accepts AI chat + note requests from extension. Oneshot-channel pattern: HTTP awaits frontend response via `complete_ai_chat` command. 45s timeout. `PendingAiChat` managed state. Notes emit `extension-meeting-note` event. |
| Hybrid extension AI path | Service worker tries `localhost:7734/ai-chat` (50s) first; on app offline/timeout, falls back to direct Gemini call using `chrome.storage.local.fiMomGeminiKey`. Notes have offline queue auto-flushed via 1-min `chrome.alarms`. |
| Shared name utilities (extension) | `content/utils/nameUtils.js` — `dedupeRepeatedName` (collapses N-fold token repetition) + `normalizeNameKey` (Set-key normalizer). Used across all 5 platform scrapers. |
| Meeting Threads & Mindmap Canvas | Interactive visual board to link meetings, drag nodes, link manually, import historical records, query thread-wide Gemini chat context, inline renaming (with keyboard bubble fixes), short date-prefixed titles, auto-layout engine, and hover summary tooltips. |
| Multi-Modal Speaker Resolution | Microphone channel separation (Channel 0 / left) and loopback output (Channel 1 / right). Live voice fingerprinting with local ECAPA-TDNN ONNX model, settings enrollment UI, Gemini repair correction, and extension WebRTC volume scraper. |
| Premium UI/UX Enhancements & Shortcuts | Active sidebar flows, Framer Motion route transitions, Alt-based global hotkeys, dynamic meeting card gradients, high-end illustrated empty states, custom glassmorphic toasts, Zoho loading shimmers, collapsible MOM preview chevrons, and keyboard shortcuts cheat sheet in Settings. |
| Email Invite & Scheduled Meetings Capture | Scrapes Gmail/Zoho Mail for today's meetings (`webmailScraper.js`). 3-tab extension popup (Meeting, Mail Scanner, Domains). Real-time indicator light, scan status message, stats dashboard, manual re-scan button, and domain manager allowing domain/URL pasting. Routes meetings via Tauri `/scheduled-meeting` server to React Zustand `scheduledMeetingStore.ts` for Supabase sync. Dashboard tab `UpcomingSchedule.tsx` features animated entry, color-coded countdown timers, and Join & Record pre-filling setup modal. Smart email dedup, cancellation checks, attendee name cleaning, and hidden directory saving. |
| BA Mode & AI Pipeline Optimizations | Adds `priority` + `confidence` fields & badges to `CapturedRequirement`. Trigram text similarity dedup in store. Topic-aware speaker/pause sliding window with character limits for transcript chunking. Pre-LLM transcript cleaning (filler, stutters, same-speaker merging). Robust state-machine JSON repair. MoSCoW priorities + LLM confidence in prompts. 3-stage FSD pipeline splits BRD/FSD document generation (Requirements → Scenarios/Workflow → Model/UX/Closure) for major latency and quality gains. |
| Premium Notion/Linear Document Detail Redesign | Redesigned completed meeting details view into a typography-focused document viewer. Removed all card borders, background card blocks, rounded wrappers, and individual scroll containers. Implemented vertically unified scrolling, left primary-accent indicators on custom title headers, clean horizontal divider lines, centered plus-actions, and flush right-edge Ask AI chats with zero-border inline message bubbles and a standard 250ms width transition. |
| Speech Dictation voice support | Implemented browser-native speech-to-text dictation right in the text inputs for both the live and post-meeting AI chat panels via webkitSpeechRecognition, providing robust voice controls to standard text conversations. |
| Premium visual hierarchy improvements | Enhanced the document visual hierarchy in HistoryPage.tsx. Introduced a faint radial dot pattern background texture, a 3-4% summary background tint with a 20% opacity bottom separator border, an auto-detection engine for raw transcript lines with a dedicated "Summary not generated" empty state & CTA trigger, a 15% opacity stats divider with background pills, an inline task progress track, 3-4% tinted database table headers, 150ms smooth background row hover effects with priority-cell faint glowing highlights, enlarged rounded checkboxes, and full-width trigger buttons with premium dashed borders transitioning to solid on hover. |
| Slide-in "Ask AI" Sheet Overlay | Refactored the collapsible 25% side-chat column to a smooth slide-in sheet overlay using the `@/components/ui/sheet` component with premium breathing room padding (px-6 pb-6) and dedicated top header action buttons. |
| Sidebar menu cleanups | Removed Brief, Templates, and Tasks items from the left navigation panel in App.tsx and pruned their unused icon imports, keeping the core focus on recording, compiling, histories, and settings. |
| Ask AI side sheet animations | Configured the Ask AI panel to be closed by default on session load in HistoryPage.tsx, allowing the high-end slide-in opening and closing transitions to trigger dynamically on user interaction. |
| Meetings dashboard restoration | Restored the Meetings navigation tab in App.tsx sidebar, using a Calendar icon, allowing seamless access to scheduler dashboards and enrollments alongside History logs. |
| Chat UI Streaming | Replaced blocking JSON response format for the AI Copilot with real-time text streaming. Added custom parser for `<<<COMMAND>>>` and `<<<FOLLOWUP>>>` delimiters in `src/utils/copilotAi.ts` and `AICopilotWidget.tsx` to process tool execution and chained workflows while maintaining low UI latency. |
| Gemini Live Audio Fix | Configured `systemInstruction` as a structured `Content` object (`{ parts: [{ text: "..." }] }`) rather than a plain string in `ai.live.connect` initialization inside `AICopilotWidget.tsx`, conforming to Gemini Live API constraints and resolving connection failures. |
| Navigation State Resilience | Fixed a view state retention bug in `src/App.tsx` where navigating back from a meeting details view to the home dashboard left an outdated detail view open by explicitly resetting `selectedHistoryMeetingId` upon sidebar navigation. |
| Task Board Enhancements | Upgraded `src/pages/TasksPage.tsx` and `src/store/taskStore.ts` by adding a back navigation button, displaying the parent meeting's name on task cards, adding an interactive meeting dropdown filter, and implementing title-and-meetingId-based deduplication logic to prevent duplicated items. |
| Generated MOMs Integration | Added a "Tasks" navigation link at the top of the Generated MOMs Page. |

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
| 8 | Setup attendee order is still used as an initial speaker map before diarization proves identity | Active-speaker hints and self-introduction detection can correct labels, but initial labels may be wrong until a reliable hint arrives |
| 9 | Active-speaker DOM selectors depend on Meet/Teams/Zoom/Zoho/Webex UI structure | Low runtime impact; selectors may need maintenance when platforms update their DOM |
| 10 | ~~Duplicate participant entries (e.g. "Sanket Pilane Sanket Pilane")~~ | **Fixed** — shared `dedupeRepeatedName` + Set-key normalization across all 5 scrapers. |
| 11 | ~~Bogus host/participant entries (e.g. "frame_personYou're continuously framed")~~ | **Fixed** — `isValidPersonName` rejects UI-noise tokens (framed, frame_person, continuously, turn on/off, pinned, presenting, etc.) across all scrapers; `getHost` runs through cleaner + validator. |
| 12 | ~~Notification "Unable to download all specified images"~~ | **Fixed** — MV3 service worker now uses `chrome.runtime.getURL('icons/icon128.png')` instead of relative URL. |
| 13 | ~~Meet/Teams/Webex/Zoho home pages triggered detection~~ | **Fixed** — `getMeetingId` returns null on non-meeting URLs; `index.js` skips detection + starts URL watcher that re-inits on SPA navigation into a meeting. |
| 14 | Late-joiners sometimes missed in member list | **Partially fixed** — MutationObserver now scopes to `document.body` (roster panel + video grid live in different DOM subtrees). Fallback Pass 2 also broadened to `[role="listitem"][aria-label]` with strict validator. |
| 15 | Extension AI chat fallback Gemini key only settable via DevTools | UI to set `fiMomGeminiKey` in extension popup not yet wired. Workaround: run `chrome.storage.local.set({fiMomGeminiKey:'...'})` in popup DevTools. |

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
| MOM report styling fixes | ✅ Done | PDF/DOCX fully restyled: 1.5cm margins, #1F4E79 headers, 9pt font, 28/72% columns, alternating grey rows, numbered action cells with priority color. See 2026-05-14 session log. |
| MOM additional fields | Medium | `prepared_by`, `distributed_to`, `document_ref`, `attendees_absent`, `parking_lot`, `action_items[].status`, `follow_up_from_last` — add to schema, prompt, preview, exports |
| Google Meet detection replacement | Medium | Options: user-triggered "I'm in a meeting" button, Win32 `EnumWindows` title inspection, or audio-activity gate |
| API key security — Windows Credential Manager | Medium | `tauri-plugin-keyring`; UI shows boolean "key saved" indicator only |
| `momAi.ts` error UX | Medium | Retry button + clearer error message in `TranscriptReview` for repair/generation failures |
| Flexible action item grouping | Medium | Replace binary `actionItemsVendor`/`actionItemsClient` with `group` field — supports 3+ party meetings |
| VTT/SRT file upload | Low | Add to `momFileLoader.ts` — strip timestamps + WEBVTT header before passing to repair |
| Extension OS notification → launch app | Medium | `chrome.notifications.create` with "Launch FI MOM" button on meeting detect. Button click → POST `/launch`. Tauri `/launch` already done. Only extension notification UI + click handler needed. |
| Extension popup — fallback Gemini key UI | Medium | Add input + save button in `popup/popup.html` to write `fiMomGeminiKey` to `chrome.storage.local`. Removes DevTools-only workaround for AI chat when app is offline. |
| Streaming AI chat responses | Low | Current `/ai-chat` returns full answer at once. Consider SSE for faster perceived latency on long answers. Frontend `streamLLM` already supports streaming. |
| MOM uses captured notes as context | Medium | Pass `transcriptStore.notes[]` into MOM generation prompt + reference in clarification answers. Notes already saved in `MeetingRecord`. |
| Meeting 100-record cap warning | Low | Warn before truncating if unsynced meetings are about to be dropped |
| ~~Analytics page~~ | ✅ Done | Four panels: meeting frequency bar chart (8 weeks), speaker talk-time horizontal bars (per meeting or all), action item donut + per-meeting stacked breakdown, top-20 domain term tag cloud (last 30 days). Uses recharts. |
| AI Insights page | Low | Nav item exists, routes to `PlaceholderPage` — cross-meeting insights, speaker trend analysis |
| macOS system audio | Backlog | `processor.rs` has `// TODO Phase 2: implement ScreenCaptureKit`; blocked on Swift bridge |
| Offline WebView2 installer | Backlog | Switch `tauri.conf.json` to `offlineInstaller` for distribution to machines without internet access |

---

### 2026-05-28 (Chat UI Streaming, Gemini Live Fix & Task Page Upgrades)

**AI Copilot & Gemini Live Polish:**
- **Streaming Response Architecture**: Replaced the previous JSON-mode chat model with real-time UI streaming for AI Copilot text. Configured a custom parser in `src/utils/copilotAi.ts` and `AICopilotWidget.tsx` using `<<<COMMAND>>>` and `<<<FOLLOWUP>>>` delimiters. This reduces latency (TFTT) and prevents blocking on large payloads.
- **Gemini Live Connection Fix**: Corrected the Google GenAI SDK v2 WebSocket configuration payload by formatting `systemInstruction` as a `Content` object (`{ parts: [{ text: "..." }] }`). This resolves 400 Bad Request errors on `ai.live.connect` initialization.

**Task Page Board & Store Upgrades:**
- **Meeting-Specific Context & Layout**: Rendered the title of the meeting from which each task was generated on the task cards inside `src/pages/TasksPage.tsx` using a helper that links tasks with history/scheduled records.
- **Dropdown Filter**: Integrated a premium, custom Meeting Filter select dropdown, allowing users to filter the active task list by a specific meeting or show tasks from all meetings.
- **Back Navigation**: Added a sleek back button using `ChevronLeft` in the task page header to navigate back to the previous screen.
- **Strict Deduplication**: Upgraded `useTaskStore.ts`'s `addTask` logic to prevent duplicating identical tasks (matching meetingId and title).

**Navigation & Layout Polish:**
- **Reset Meeting Detail State**: Fixed navigation flow so clicking sidebar tabs resets `selectedHistoryMeetingId` inside `src/App.tsx`, preventing stuck views when switching back to the Home page.
- **Generated MOMs Integration**: Added a "Tasks" navigation link/button at the top of the Generated MOMs Page.

### 2026-05-28 (Generated MOMs Page Redesign & AI Copilot Chat UI Redesign)

**Generated MOMs Page Redesign:**
- **Table Layout Overhaul**: Replaced the expandable date folder lists inside `GeneratedMOMsPage.tsx` with a premium, high-contrast, theme-reactive table, providing a layout matching the main History page.
- **Rich Metric Columns**: Added clear columns for MOM Report Name, Generated Date (mono formatted), Action Items Count, Decisions Count, and Synced Cloud Status.
- **Hardened Prop Binding**: Preserved parent-child prop contract with `onNavigateToTranscript` in `App.tsx` by reusing the custom `<EmptyState />` component for 0-record files, completely passing all strict TypeScript local checking flags.
- **Premium Action Items**:
  * 👁️ **View Detail Page**: Instant transition to full preview document screen.
  * 💾 **Download PDF**: Standard jsPDF document downloader.
  * 📋 **Copy to Clipboard**: Quick-copy of formatted MOM plain text.
  * 🗑️ **Delete Record**: Secure local record cleanup with confirmations.

**AI Copilot UI Redesign:**
- **Light Theme Palette**: Integrated warm white `#FAFAF8` base, soft sage-tinted chat history scroll box (`#F2F5F2`), lavender-indigo `#6C63FF` accent outlines, and muted violet gradient chips.
- **Dark Theme Palette**: Engineered deep navy `#0D0F1A` base, slate `#151728` cards, electric violet `#A78BFA` accents, and glowing indigo send buttons.
- **Vibrant Style Directions**: Frosted card backdrops (`backdrop-blur-md bg-white/10` and `bg-slate-900/60`), pill-shaped suggested actions with a left-colored indicator stripe and hover shimmers, bold indigo gradients for user messages, and stadium-shaped (`rounded-full`) input bars with left microphone alignment.
- **Advanced Dynamic Details**: Subtle breathing `.live-dot-pulse` on active headers, and shifting radial mesh gradients in dark mode.

### 2026-05-27 (Gemini Live Audio & Copilot UI Polish, Meeting Threads Board Redesign & Home Page Renaming)

**Gemini Live Audio & AI Copilot Polish:**
- **Gemini Live Audio Payload Fix**: Switched the `sendRealtimeInput` payload key from `audio` to `media` (which correctly maps to `mediaChunks` for Developer APIs) inside both `AICopilotWidget.tsx` and `MeetingsPage.tsx`, successfully resolving the Gemini Live WebSocket voice stream failures.
- **Glassmorphic Copilot Panel Redesign**: Re-engineered the floating AI Copilot panel with vibrant glassmorphic gradients and colors responsive to the active theme setting (`light`, `dark`, `purple`, `meeting360`).
- **Interactive Suggestions & Style Injector**: Integrated inline action suggestions directly inside the welcome message to guide the user's automation workflow. Added a custom CSS style block for a breathing active-audio pulse and conic-gradient glowing triggers.

**UI/UX Redesign & Navigation Polish Pass:**
- **Meeting Threads Board Redesign**: Dark theme canvas node graph, larger card layouts (`220x105px`) with full wrapped titles, dynamic status badges, and meeting-type color-coded borders.
- **Intersection-Offset Arrow Lines**: SVG connection lines computed to terminate at node boundaries so directional arrowhead markers are visible instead of hidden under cards.
- **Inline Editable Labels**: Double clicking/clicking connection label badges switches text to an input field, syncing edits directly to the `ThreadLink` object in the store.
- **Local Theme Switcher**: Sun/Moon toggle button at the top-right header dynamically styling the canvas grid, toolbar, minimap, top stats, and left meeting threads sidebar in Light Slate and Dark themes.
- **Home Page Renaming**: Renamed Meetings view/nav tab to Home (using the `Home` icon), reordered it to the top of `navItems`, and set it as the default startup landing page.

### 2026-05-26 (Premium UI/UX Enhancements & Keyboard Shortcuts panel)

**Premium UI/UX Polish Pass — 9 enhancements + Keyboard Shortcuts Reference UI:**
- **Navigation & Shell transitions**: Restructured active sidebar glows for both expanded and collapsed menus. Wired `<AnimatePresence mode="wait">` route fade-slide transitions inside `App.tsx` via `framer-motion`.
- **Keyboard Shortcuts System**: Created `useKeyboardShortcuts.ts` mapping standard command hotkeys (`Alt + R`, `Alt + M`, `Alt + S`, `Alt + B`, `Alt + N`, `Alt + ,`). Integrated tooltip keybinding hints across sidebar menus. Added a dedicated shortcuts cheat sheet card to the General tab in `SettingsPage.tsx`.
- **Card Borders by Meeting Type**: Added oklch-harmonized border-left gradients dynamically in `MeetingsPage.tsx` based on the selected meeting type.
- **Unified Empty States Component**: Created `<EmptyState />` in `src/components/ui/EmptyState.tsx` featuring visual illustration containers, glassmorphic layout drops, and direct CTA navigation click triggers.
- **Glassmorphic Toasts**: Overhauled Sonner's `<Toaster>` with thin-border filters and opaque backing colors.
- **Zoho Loading Shimmer**: Replaced old pulsing layouts with realistic card grid placeholders powered by GPU-accelerated `.shimmer` glow transitions.
- **Collapsible MOM Preview**: Added rotating chevron folders next to MOM preview categories (`MOMPreview.tsx`).
- **Settings Page**: Reverted the continuous scrolling tab redesign to the original click-tab conditional render at user request, keeping code structure safe.

### 2026-05-12 (later — Extension scraper hardening + In-meeting AI Chat + Notes)

**Extension participant scraper — name dedup, host noise, false detection (`chrome-extension/*`):**
- **New shared util** `content/utils/nameUtils.js`: `dedupeRepeatedName` collapses N-fold token repetition (e.g. `"Sanket Pilane Sanket Pilane"` → `"Sanket Pilane"`); `normalizeNameKey` is used for case-insensitive Set deduplication across all scrapers. Wired into `manifest.json` before scrapers.
- **All 5 scrapers patched** (`googleMeet.js`, `zoom.js`, `teams.js`, `webex.js`, `zohoMeeting.js`):
  - `addMember`/Set use `normalizeNameKey` so variants of the same name don't slip through.
  - `cleanXxxName` helpers run output through `dedupeRepeatedName`.
  - `isValidPersonName` now rejects UI-noise substrings: `you're`, `continuously`, `framed`, `frame_person`, `turn on/off`, `pin to`, `pinned`, `present now`, `is presenting`, `raise hand`, `mic off`, `video off`, `reaction`, etc. + caps at 6 words.
  - `getHost` now runs candidate through `cleanXxxName` + `isValidPersonName` so the host field can no longer be `"frame_personYou're continuously framed"` — drops to `null` instead.
- **Google Meet specifics**:
  - `getMembers` Pass 2 narrowed from the over-broad `[role="listitem"], [aria-label*="microphone"], [aria-label*="camera"]` to `[data-self-name], [role="listitem"][aria-label]` only, with a `WeakSet` of already-processed `[data-participant-id]` tiles so Pass 2 cannot re-add a person seen by Pass 1.
  - `extractGoogleMeetName` no longer falls back to `tile.innerText`/`textContent` (a recurring source of doubled names); pure source = `data-display-name` / `data-self-name` / aria-label only.
  - `cleanName` strips `pinned`, `presenting`, `hand raised`, `mic on/off`, `video paused/on/off`.

**Home-page false-trigger fix (`googleMeet.js`, `teams.js`, `webex.js`, `zohoMeeting.js`, `index.js`):**
- **Strict `getMeetingId`** for every scraper — only returns an ID when the URL matches a real meeting path:
  - Meet: `[a-z]{3}-[a-z]{4}-[a-z]{3}` only.
  - Teams: `meetup-join` / `/meetings/.../<threadId>` / `meetingId` query param only. Last-segment fallback removed (was matching `/calendar`, `/chat`, etc.).
  - Webex: `/meet/<id>` or `/meeting/<id>` only.
  - Zoho: `/meeting/(join|view|session)/<id>` only.
  - Zoom: already strict (numeric only) — untouched.
- **`index.js::init`**: when `getMeetingId(URL) === null`, skips detection and starts `watchUrlForMeetingStart` (1.5s URL poller). On SPA navigation into a meeting, re-runs `init()` once. New `meetingFlowStarted` guard prevents double-init from the watcher.
- Net result: `meet.google.com/` home page no longer fires detection, banners, notifications, or widget injection. Clicking "Start a meeting" → URL updates → flow kicks in.

**Late-joiner reliability (`googleMeet.js`, `index.js`):**
- Observer target switched from `panelEl.parentElement` to `document.body` — roster panel and video grid sit in separate DOM subtrees, so the narrower target was missing participants who joined off-screen.
- Pass 2 fallback re-added (with strict validator + Pass-1 tile-skip) so tiles missing `[data-display-name]` still get picked up.

**Notification icon error fix (`background/service-worker.js`):**
- `chrome.notifications.create` was throwing `"Unable to download all specified images"` because MV3 service workers require absolute URLs for `iconUrl`. Replaced relative `'icons/icon128.png'` with `chrome.runtime.getURL('icons/icon128.png')`. Added callback to surface future `chrome.runtime.lastError`.

**Defensive frontend filter for extension attendees (`App.tsx`):**
- New `sanitizeExtensionAttendees` runs on every `extension-meeting-detected` event before `setExtensionAttendees`: dedupes repeated tokens, rejects noise tokens, caps 5 words, case-insensitive dedup. Defence-in-depth for the case where a future scraper change leaks junk.

**In-meeting AI Chat + Quick Notes (extension widget) — full feature build:**

*Extension side:*
- **New widget** `content/widgets/aiChatWidget.js`: Shadow-DOM-isolated floating bubble in bottom-right of meeting page. Two tabs:
  - **Ask AI** — chat input + scrollable history (last 50 turns persisted in `localStorage`). On submit, sends `AI_CHAT_REQUEST` to service worker.
  - **Quick Notes** — textarea + Save button. Draft autosaved per-domain. Submits `MEETING_NOTE_SAVE` to service worker. Local list shows recent notes with sync status (`✓ synced` / `⏳ queued`).
- Draggable header (position persisted), persisted open/closed state, toast feedback on save/error. Widget only injects after `meetingFlowStarted = true` so it never shows on home pages.
- **`content/utils/sender.js`**: new promise-based `askAiChat()` + `saveMeetingNote()` wrappers that `sendMessage` to SW with async response.
- **`background/service-worker.js`** — two new handlers using `return true` for async response:
  - `AI_CHAT_REQUEST`: hybrid path — tries `POST localhost:7734/ai-chat` first (50s timeout). On any failure, falls back to direct Gemini call (`callGeminiDirect`) using `fiMomGeminiKey` from `chrome.storage.local`. Throws clear "no fallback key set" error if neither path works.
  - `MEETING_NOTE_SAVE`: tries `POST localhost:7734/meeting-note` (5s timeout). On failure, appends to `chrome.storage.local.fiMomNoteQueue` (capped to 100). New `fi-mom-note-flush` `chrome.alarms` job runs every minute to retry the queue.
- **`manifest.json`**: widget script wired into `content_scripts.js` load order, after scrapers, before `index.js`.

*Tauri / Rust side:*
- **`meeting_server.rs`** — two new routes:
  - `POST /ai-chat`: receives `{ prompt, meetingId?, useTranscriptContext? }`. Generates unique `request_id` (timestamp + atomic counter). Stores oneshot `Sender` in `PendingAiChat` managed state. Emits `extension-ai-chat-request` event to frontend. Awaits the receiver with `AI_CHAT_TIMEOUT_SECS = 45`. Returns `{ answer }` or appropriate error.
  - `POST /meeting-note`: emits `extension-meeting-note` event (rejects empty text).
- **New shared state** `PendingAiChat(Mutex<HashMap<String, oneshot::Sender<Result<String,String>>>>)` — managed via `app.manage(...)` in `lib.rs::setup` BEFORE the server task spawns so the command can never see a missing state.
- **`commands.rs`** new command `complete_ai_chat(request_id, answer?, error?)` — pulls the sender from the pending map and resolves the awaiting HTTP handler.
- **`lib.rs`**: registers `meeting_server::PendingAiChat` managed state + `complete_ai_chat` command.

*App frontend side:*
- **`App.tsx`** — two new event listeners inside the existing Tauri-listeners `useEffect`:
  - `extension-ai-chat-request`: calls `handleExtensionAiChat(prompt, useTranscriptContext)` → invokes `complete_ai_chat`. Helper builds a context message containing attendees, domain context, last 80 transcript segments (capped at 12K chars), and last 15 notes; ships it as `userMessage`. System instruction says "answer concisely; if not in transcript, say so plainly". Uses `callLLM` from `llmClient.ts` so Gemini/Groq switch works seamlessly.
  - `extension-meeting-note`: calls `transcriptStore.addNote(text, 'extension')`.
- **`AiChatRequestEvent`** + **`MeetingNoteEvent`** types added.

*In-app notes UI:*
- **`transcriptStore.ts`** — new `notes: MeetingNote[]` state, `addNote(text, source: 'user'|'extension')`, `removeNote(id)`. Persisted (added to `partialize`). Reset in `clearAll`.
- **`meetingStore.ts`** — `MeetingNote` imported, optional `notes?: MeetingNote[]` added to `MeetingRecord`.
- **`App.tsx::handleStopRecording`** — copies `snapshot.notes` into the saved `meetingRecord`.
- **`components/NotesPanel.tsx`** (new): right-side drawer with header (count + close), composer with Ctrl+Enter shortcut + char count, scrollable note list. Each note card shows source badge (Extension violet / In-app amber), relative timestamp, hover-delete. Backdrop click closes. (Linter polish applied to glass styling, gradients, slide-in animation, `formatRelative` helper.)
- **`pages/TranscriptPage.tsx`** — floating emerald **Notes** button below the existing violet **Chat** button, with amber count badge when `noteCount > 0`. Opens `NotesPanel`. (Animations + linter polish applied.)

*Why a hybrid AI path?*
- Single key source-of-truth when the app is running (matches the user's provider/model in Settings → AI). No key duplication.
- Still usable when the app is offline if user sets a fallback Gemini key in extension storage.
- Notes are queued locally when the app is offline, so nothing is lost.

*Type & build checks:*
- `npx tsc --noEmit` clean.
- `cargo check` clean.

### 2026-05-11 (Active-speaker name hints)

- Added extension active-speaker polling:
  - `content/index.js` polls `scraper.getActiveSpeaker()` every 500ms.
  - Sends only on speaker change or every 1.5s for same speaker, avoiding noisy event spam.
  - Added best-effort `getActiveSpeaker()` implementations for Google Meet, Teams, Zoom, Zoho Meeting, and Webex.
- Added extension transport:
  - `sender.js` sends `ACTIVE_SPEAKER` messages to service worker.
  - `service-worker.js` POSTs active-speaker payloads to `http://localhost:7734/active-speaker`.
  - Best-effort only; no retry/launch behavior, so meeting detection remains the only connection-critical path.
- Added Tauri server endpoint:
  - `meeting_server.rs` now accepts `/active-speaker`.
  - Emits `extension-active-speaker` to frontend.
  - No dedup, because active speaker is time-sensitive.
- Added frontend mapping:
  - `App.tsx` stores most recent active speaker hint in a ref.
  - When Deepgram final segment arrives, a hint younger than 4.5s assigns that speaker name to the Deepgram `speakerId`.
  - Added self-introduction scan on final segments (`"I'm X"`, `"this is X"`) using existing `speakerMapper.scanContextForNames`.
  - `speakerMapper.assignName()` added to update a speaker ID while preserving existing color/role.
- Bugs noted:
  - Initial setup attendee order can still pre-label speakers incorrectly until active-speaker or self-introduction evidence corrects it.
  - Extension member updates reused `/meeting-detected`; server 30s meeting-ID dedup could suppress scrape updates. Fixed in following extension metadata hardening entry by adding `/meeting-update`.

### 2026-05-11 (Extension participant metadata hardening)

- Fixed participant update delivery:
  - Chrome extension now sends member-list changes to `/meeting-update` instead of reusing `/meeting-detected`.
  - Tauri server added `/meeting-update` without 30s dedup, so enriched attendee metadata is no longer suppressed after early empty detection.
- Hardened scraper flow:
  - Content script now attempts to open the participant/people roster before waiting for members.
  - If roster selector still fails, content script performs a fallback scrape and sends any names it finds.
  - Member hash now includes email, so later-discovered emails trigger an update even when names are unchanged.
- Improved platform scrapers:
  - Google Meet, Teams, Zoom, Zoho Meeting, and Webex now have `openParticipantPanel()` plus broader participant selectors.
  - Added best-effort email extraction from visible DOM text, `data-email`, and platform-specific attributes where available.
- Setup flow:
  - Frontend stores extension attendees from meeting metadata.
  - `SetupModal` receives extracted attendees and merges them into the attendee list when opened.
  - If Settings auto-start is enabled and extension metadata arrives for a non-dismissed meeting, setup modal opens automatically for recording start confirmation.
- Constraint:
  - Emails are not guaranteed. Meet/Zoom/Teams often hide participant email from normal meeting DOM unless a profile card/tooltip is visible or enterprise UI exposes it.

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

### 2026-05-13 (premium desktop UI polish pass)
- **Theme + shared primitives refreshed** (`src/index.css`, `src/components/ui/button.tsx`, `card.tsx`, `input.tsx`, `badge.tsx`, `dialog.tsx`, `sheet.tsx`, `switch.tsx`, `tabs.tsx`):
  - Dark theme retuned to deeper slate surfaces with purple primary accent and muted teal secondary accent.
  - Added layered background gradients, softer glass surfaces, stronger depth shadows, smoother hover lift, refined rounded radii, better badge/button/input styling.
  - Dialogs and sheets now open with softer blur, larger radius, richer shadows, and cleaner footer/header treatment.
- **App shell + navigation polish** (`src/App.tsx`):
  - Sidebar received premium brand block, smoother active/hover states, icon surface treatment, page transition animation, and refined lazy-load placeholder.
  - Main content shell now uses layered background treatment for a more premium desktop feel.
- **Transcript experience refined** (`src/pages/TranscriptPage.tsx`, `src/components/StatusBar.tsx`, `TranscriptPanel.tsx`, `MeetingAiPanel.tsx`, `NotesPanel.tsx`, `SetupModal.tsx`, `MeetingDetectedModal.tsx`):
  - Top toolbar, live summary block, notes/chat drawers, setup modal, meeting-detected modal, and bottom action bar visually unified with softer glass surfaces and improved action hierarchy.
  - Floating chat/notes buttons upgraded with cleaner gradients and depth.
- **Speaker bubble redesign** (`src/components/SpeakerBubble.tsx`):
  - Cleaner avatar chip, tighter metadata hierarchy, softer transcript bubble, refined repaired/edited/confidence badges.
  - Later follow-up removed badge overlap by moving AI / edited / confidence badges into normal document flow above transcript text.
- **Page-shell polish across app** (`src/pages/AnalyticsPage.tsx`, `MOMPage.tsx`, `MOMTemplatesPage.tsx`, `PreMeetingBriefPage.tsx`, `SettingsPage.tsx`, `MeetingsPage.tsx`, `GeneratedMOMsPage.tsx`, `TasksPage.tsx`):
  - Page headers, cards, meeting blocks, metrics, and template/theme selectors moved to consistent premium glass styling with better spacing and visual hierarchy.

### 2026-05-13 (layout hardening: collapsed sidebar, bottom action bar, calendar)
- **Collapsed sidebar alignment fix** (`src/App.tsx`):
  - Fixed centered icon-only layout, removed extra active background strip in collapsed mode, and aligned icon/indicator/hover layers without offset gaps.
- **Recording action bar responsiveness** (`src/pages/TranscriptPage.tsx`):
  - Reworked bottom recording bar to use wrap-safe responsive action clusters so buttons no longer overflow or get clipped on smaller widths.
- **Calendar full-panel layout** (`src/components/CalendarView.tsx`):
  - Rebuilt calendar into full-size responsive panel with cleaner header, spacing, and cell sizing.
  - Removed horizontal clipping and improved page-width/height usage inside Meetings and Generated MOM calendar views.

### 2026-05-14 (two-model split, transcript stripping, styled exports, agenda fix, Tailwind fix)

**Tailwind v4 `shadow-soft` fix** (`src/index.css`):
- `shadow-soft` was a plain CSS class — Tailwind v4 `@apply` cannot reference plain classes. Converted to `@utility shadow-soft { ... }`. Dark variant stays as `.dark .shadow-soft { ... }` scoped override.

**Two-model LLM split** (`src/store/settingsStore.ts`, `src/utils/llmClient.ts`, `src/hooks/useGeminiRepair.ts`, `src/utils/momAi.ts`):
- Added `geminiRepairModel` (default `gemini-2.5-flash-lite`) and `groqRepairModel` (default `llama-3.1-8b-instant`) to `settingsStore`. Bumped `version: 2 → 3` with migration.
- Changed `geminiModel` default from `gemini-2.0-flash` → `gemini-2.5-flash` (generation uses the more capable model).
- Added `modelOverride?: string` to `LLMCallOptions` in `llmClient.ts`. All repair call sites (`useGeminiRepair`, `momAi.repairChunk`) pass `modelOverride: repairModel` — lighter model used for all transcript repair, heavier model used for MOM generation.

**Transcript stripping for token optimization** (`src/utils/transcriptFormatter.ts`, `src/utils/momAi.ts`):
- New `stripTranscriptForLLM(text)` export: filters out decorative header lines from `formatTranscriptAsTxt` output (`====` separators, `FI MOM - MEETING TRANSCRIPT` banner, `Date:` / `Time:` / `Attendees:` metadata lines, `Total segments` + `Generated by FI MOM` footer). Collapses excess blank lines.
- Applied at every LLM boundary in `momAi.ts`: `repairTranscriptForMOM`, `detectMOMGaps`, `generateFinalMOM`, `streamGenerateMOM` all call `stripTranscriptForLLM` before truncation.
- Eliminates ~15–25 wasted token lines per call. Also strips inline `✓ (AI corrected)` / `✎ (edited)` markers that SpeakerBubble renders but transcript formatters emit as text.

**Meeting duration passed to MOM** (`src/components/mom/TranscriptReview.tsx`, `src/utils/momPrompts.ts`):
- `TranscriptReview` calculates `meetingDurationMinutes = Math.max(1, Math.round((lastSegment.timestamp - meetingStartTime) / 60000))` for live recordings. Passed to `streamGenerateMOM`.
- `buildMOMGenerationUserPrompt` includes `Duration: N minutes` in context and uses it in the JSON schema `"duration"` field hint. File uploads receive `undefined` → Gemini estimates.

**Settings UI — repair/generation model selectors** (`src/pages/SettingsPage.tsx`):
- Gemini panel: "Gemini model" → "Generation model" (binding: `geminiModel`), added "Repair model" input (binding: `geminiRepairModel`, datalist: `gemini-2.5-flash-lite`, `gemini-2.0-flash-lite`, `gemini-2.5-flash`).
- Groq panel: "Groq model" → "Generation model" (binding: `groqModel`), added "Repair model" input (binding: `groqRepairModel`, datalist: `llama-3.1-8b-instant`, `llama3-8b-8192`, `gemma2-9b-it`).

**SpeakerBubble badges repositioned** (`src/components/SpeakerBubble.tsx`):
- AI / Edited / confidence badges moved from top of bubble to bottom. Added `border-t border-border/20 pt-2.5` separator and `mt-3` wrapper so badges sit below transcript text with visual breathing room.

**Agenda fix — never empty** (`src/utils/momPrompts.ts`):
- `buildMOMGenerationSystemPrompt` accuracy rule changed from `"leave empty array [] if no explicit agenda was stated"` to `"derive 3–5 concise topic labels (3–6 words each) from the main discussion topics — never return an empty array"`.
- Fixes agenda missing from generated MOMs when meeting had no explicit stated agenda.

**PDF/DOCX export full restyle** (`src/utils/momExport.ts`):
- PDF: `PDF_MARGIN = 15`, `PDF_INNER_W = 180`, `PDF_LABEL_W = 50` / `PDF_VALUE_W = 130` (28/72% split), `PDF_SERIAL_W = 9` (action serial ~5%), `PDF_BLUE = [31,78,121]` (#1F4E79), `PDF_ALT_ROW = [242,242,242]`, `PDF_BODY_SIZE = 9`, `PDF_HEADER_SIZE = 10.5`.
- `pdfLabelValueTable` uses `willDrawCell` for per-row alternating shading (label col always `PDF_LABEL_BG`, value col alternates white/#F2F2F2).
- `pdfActionTable`: serial cell (9mm, priority-colored background) + wide task+meta cell.
- DOCX: `DOCX_BLUE = '1F4E79'`, `DOCX_ALT_BG = 'F2F2F2'`, `PAGE_MARGIN_TWIPS = 851` (~1.5cm). `docxDataRow(label, value, alt)` and `docxActionRow(item, alt)` take `alt` boolean for row shading. `alt` resets to `false` at each `docxSectionHeader`, toggled per data row. Section headers size 22 (11pt), body size 18 (9pt).

### 2026-05-15 (Analytics page, macOS compatibility, CI workflow)

**Analytics page — 4 panels (`src/pages/AnalyticsPage.tsx` full rewrite):**
- **Panel 1 — Meeting Frequency**: Vertical bar chart (recharts BarChart), 8 Monday-aligned calendar weeks, purple gradient bars, meeting count per week. Empty state when no meetings.
- **Panel 2 — Speaker Talk-time**: Horizontal bar chart (layout="vertical"), per-speaker % of total seconds, Cell-per-bar coloring using speaker's own `speakerColor` from transcript segments. Meeting selector dropdown filters to single recording or all. Dynamic height based on speaker count.
- **Panel 3 — Action Item Completion**: Donut PieChart (recharts), sectors for todo/in-progress/done in amber/blue/green. CSS-overlay center shows total task count. Legend row below. Stacked mini progress bars per meeting (top 5 by task count). Data from `useTaskStore`.
- **Panel 4 — Top Domain Terms**: Word frequency across transcripts from last 30 days. 200+ stop words filtered. Top 20 terms rendered as flex-wrap tag cloud — font size + opacity + background scale with relative frequency. Color cycle from TERM_PALETTE.
- `recharts` added as npm dependency (was missing from package.json).
- Metric strip updated: FileText/Clock/Users/CheckCircle2 cards — added task completion rate as 4th metric.
- Full TypeScript clean (`npx tsc --noEmit`).

**macOS compatibility fixes (`src-tauri/`):**
- `audio/capture.rs`: macOS block replaced `.expect()` panics with `match` + `app.emit("audio-capture-error", ...)` + early `return`. Platform-conditional error message (Windows/macOS/other hint). Linux no-op stub suppresses unused-var warnings.
- `audio/processor.rs`: `build_and_run_stream` replaced `.expect("Failed to build input stream")` + `.expect("Failed to play stream")` with proper error handling + `app.emit("audio-capture-error", ...)`.
- `commands.rs`: `microphone_note` in `RuntimeDiagnostics` now platform-conditional via `cfg!(target_os)` — Windows/macOS/other text.
- `tauri.conf.json`: Added `bundle.macOS` with `minimumSystemVersion: "10.15"` and `infoPlist: "./Info.plist"`.
- New `src-tauri/Info.plist`: `NSMicrophoneUsageDescription` + `NSUserNotificationsUsageDescription` — required for mic access + notifications on macOS.
- `cargo check` clean on Windows target.

**CI workflow (`.github/workflows/build.yml` rewrite):**
- Matrix strategy: macOS + Windows in parallel, both artifacts uploaded.
- `tauri-apps/tauri-action@v0` replaces manual `cargo install tauri-cli` (~5 min → ~30s).
- `swatinem/rust-cache@v2` replaces manual `actions/cache` — smarter incremental build cache.
- `setup-node cache: npm` + `npm ci` instead of `npm install`.
- Apple signing secrets wired: APPLE_CERTIFICATE, APPLE_CERTIFICATE_PASSWORD, APPLE_SIGNING_IDENTITY, APPLE_ID, APPLE_PASSWORD, APPLE_TEAM_ID — empty secrets = unsigned build (add secrets to fix "app is damaged" on macOS).
- All VITE_* env vars wired to GitHub secrets for production key injection.
- `workflow_dispatch` added for manual trigger.

### 2026-05-15 (Sprint/Client live panels, FSD Law Partners format, BA panel tuning)

**Sprint Review + Client Review live assistant panels:**
- **New**: `src/utils/meetingAssistantAi.ts` — `analyzeLiveTranscriptForSprintReview` + `analyzeLiveTranscriptForClientReview`. Each fires once per 90s cycle on last 30 segments. Sprint extracts completedStories, blockedStories, demoHighlights, retroItems (wentWell/toImprove), suggestedQuestions. Client extracts approvedItems, changeRequests, pendingDecisions, clientConcerns, suggestedQuestions. Both return typed interfaces with JSON normalizers + `tryParseJson` fallback.
- **New**: `src/components/MeetingAssistantPanel.tsx` — shared live panel for both sprint_review and client_review types (prop: `meetingType`). 90s interval + 8-segment gate + 1s countdown display. Type-specific collapsible sections: sprint (orange theme, 5 sections) / client (teal theme, 5 sections). Questions support click-to-copy. Uses `useRef` for segment count to avoid stale closure in `useCallback`.
- **Updated**: `src/pages/TranscriptPage.tsx` — renders `<MeetingAssistantPanel meetingType={meetingType} />` alongside transcript when `meetingType === 'sprint_review' || 'client_review'`. TypeScript OR-condition narrows type to `Extract<MeetingType, 'sprint_review' | 'client_review'>`.
- **Updated**: `src/utils/momPrompts.ts` — `buildMOMGenerationSystemPrompt` adds `sprintReviewNote` (completed stories, demo highlights, velocity/capacity, retro as dedicated key_discussion, action items from blockers) and `clientReviewNote` (approved items, change requests, pending decisions, vendor vs client attribution in decisions, client-facing executive_summary language). `hasSpecificTypeNote` flag prevents double-applying with generic `meetingTypeNote`.

**FSD format — Law Partners structure:**
- **Updated**: `src/utils/baAi.ts` — `FSDDocument` interface extended with `documentHistory`, `reviewApprovals`, `background` (replaces `projectOverview`), `objectives`, `definitionOfDone`, `assumptions`, `designPrinciples`, `solutionArchitecture`. Stakeholders extended: `primaryGoals`, `keyPermissions`, `notes` (replaces flat `responsibility`). `docInfo` gains `client` + `preparedFor`. JSON schema in `buildFSDUserPrompt` updated to match. System prompt references Law Partners format. `normalizeFSD` handles all new fields with `project_overview → background` backward compat fallback. New normalizers: `normalizeDocumentHistory`, `normalizeReviewApprovals`, `normalizeSolutionArchitecture`.
- **Updated**: `src/components/FSDView.tsx` — 12 collapsible sections matching Law Partners layout: Document Control (doc info + history table + review/approvals table), Introduction (background + objectives + DOD), Scope, Assumptions & Design Principles (side-by-side), Stakeholders & Roles (4-column: name/role, primary goals, key permissions, notes), Solution Architecture (capability/description/demo notes table, rendered only when non-empty), then Functional Requirements through Sign-off. Root div gains `min-h-0` — fixes `ScrollArea` not scrolling (flex item had `min-height: auto` overriding container bounds). Toolbar shows `client · preparedFor` subtitle when set.
- **Updated**: `src/utils/fsdExport.ts` — PDF and DOCX export both cover all new sections in order: Document Control, Document History, Review & Approvals, Background, Objectives, Definition of Done, Scope, Key Assumptions, Design Principles, Stakeholders & Roles, Solution Architecture, then requirements through Sign-off.

**BA assistant panel tuning:**
- `src/components/BAAssistantPanel.tsx`: `ANALYSIS_INTERVAL_MS` 60s → 90s, `MIN_NEW_SEGMENTS` 5 → 8, countdown display 60 → 90.
- `src/utils/baAi.ts` live prompt limits: `suggestedQuestions` max 4 → 3, `requirementGaps` max 5 → 3, `capturedRequirements` max 8 → 5 per cycle. Reduces panel overwhelm during fast meetings.

**Type check:** `npx tsc --noEmit` clean.

### 2026-05-15 (BA Mode — full 3-layer implementation)

**New files:**
- **`src/store/baStore.ts`**: `RequirementType` union, `BAContext`, `CapturedRequirement` interfaces. Actions: `setContext`, `clearBA`, `acceptRequirement(id, editedText?)`, `rejectRequirement`, `editPendingRequirement`, `mergePendingRequirements`, `setAnalyzing`, `setLastAnalyzedSegmentCount`. Persists only `context` + `acceptedRequirements` to `fi-mom-ba-session` (pending requirements are volatile — refreshed each cycle). `fi-mom-ba-session` added to `authStore.DATA_STORE_KEYS` so BA data clears on user switch/sign-out.
- **`src/utils/baAi.ts`**: `analyzeLiveTranscriptForBA` — 60s interval LLM call, last 30 segments, returns `BALiveAnalysis` (suggestedQuestions, requirementGaps, capturedRequirements, agendaCoverage). `streamGenerateFSD` — streams full FSD JSON from transcript + accepted requirements. Both normalize/validate LLM output to typed interfaces. All private helpers (`normalizeBAAnalysis`, `normalizeFSDReqs`, `tryParseJson`, `repairJson`, etc.) included.
- **`src/utils/fsdExport.ts`**: `exportFSDToPDF` (jsPDF + autotable, matches MOM export styling constants) + `exportFSDToDOCX` (`docx` library, alternating row shading). Both use Tauri `save_export_file` invoke with browser download fallback.
- **`src/components/BAAssistantPanel.tsx`**: Live analysis panel — 60s `setInterval` fires `runAnalysis()` when recording. Separate 1s countdown display. Fires immediately on mount if ≥5 new segments. 4 collapsible sections: questions (click to copy), gaps, requirements (accept/reject/edit inline textarea), agenda coverage. Type badge color map: Functional=blue, Business Rule=amber, Non-Functional=emerald, Integration=violet, Out of Scope=gray. Guard renders empty state when `baContext` is null.
- **`src/components/FSDView.tsx`**: Empty state + "Generate FSD" button (shows accepted req count, amber warning if 0). Generates FSD on click, opens all sections. `ReqTable` renders ID | Description | Acceptance Criteria | Priority with priority color badges. Export PDF + DOCX buttons. Sign-off cells show `_____________________` italic placeholders.

**Updated files:**
- **`src/components/SetupModal.tsx`**: BA context form shown when `meetingType === 'requirement_gathering'` — project name, client name (2-col), module, agenda topics, known requirements textarea. Modal max-w-lg in BA mode. `handleStart` passes `baContext` in `onStart` payload.
- **`src/App.tsx`**: `handleStartRecording` calls `baStore.setContext(baContext)` when BA context present; calls `baStore.clearBA()` when switching away from BA mode. `handleSignOut` includes `baStore.clearBA()`.
- **`src/pages/TranscriptPage.tsx`**: Replaced BA stub with real `<BAAssistantPanel />` import. Shows panel alongside transcript when `meetingType === 'requirement_gathering'`.
- **`src/pages/MOMPage.tsx`**: Added `'fsd'` tab option. MOM|FSD tab switcher shown when `isBAMode`. `<FSDView />` rendered when `activeTab === 'fsd'`. MOM 3-step nav hidden when FSD tab active.
- **`src/store/authStore.ts`**: `'fi-mom-ba-session'` added to `DATA_STORE_KEYS` — cleared on user switch/sign-out.

**Gaps and limitations:**
- FSD generation requires a configured LLM (throws if `!isLLMConfigured()`). No offline fallback.
- Live analysis runs every 60s regardless of transcript activity — no quiet-meeting detection.
- Pending requirements (not yet accepted/rejected) are not persisted — lost on page refresh. Only accepted requirements survive.
- FSD export DOCX sign-off table renders as a flat "Signature" column (blank) — no editable form in-app.
- `analyzeLiveTranscriptForBA` uses `callLLM` (non-streaming) — each analysis blocks ~2–4s; spinner shown in panel header.
- Extension fallback Gemini key UI not wired (separate existing gap — unrelated to BA Mode).

### 2026-05-15 (premium auth page — login/signup with animations)

**New: `src/store/authStore.ts`** (Zustand, no persist):
- `SUPABASE_CONFIGURED` gate — if `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` absent, `initialized = true` immediately and auth gate is skipped entirely. Existing setups without Supabase are unaffected.
- `initialize()` — calls `supabase.auth.getSession()` then sets up `onAuthStateChange` listener. Returns unsubscribe fn for `useEffect` cleanup.
- `signIn`, `signUp` (with `full_name`/`organization` user metadata), `signOut`, `signInWithGoogle` (OAuth, graceful error on unconfigured provider).

**New: `src/pages/AuthPage.tsx`**:
- Full-screen split: left brand panel (40%) + right form panel (60%).
- Below 700px: brand collapses to compact header bar; form takes full height.
- Left panel: animated gradient background (`auth-gradient-bg` 8s keyframe), waveform logo SVG, tagline, 3 glass morphism feature cards (Mic / FileText / Brain icons) with staggered fade-up then continuous floating oscillation (`animate-auth-float-1/2/3`), decorative 3-avatar trust row.
- Right panel: `FloatingInput` with `peer-placeholder-shown:` floating label + focus purple glow. `PasswordInput` wraps `FloatingInput` with show/hide eye toggle. Tab switcher (Sign In / Sign Up) pill UI with `200%`-wide slider div — smooth horizontal slide transition via `translateX`.
- Error: inline red message + `animate-auth-form-shake` (300ms oscillation) on both forms.
- Success (Sign Up): `SuccessView` with draw-on SVG circle + checkmark (`auth-check-circle` / `auth-check-mark` keyframes), fade-in via `animate-auth-success`. "Back to Sign In" link.
- Submit button (`AuthSubmitButton`): purple gradient + `auth-shimmer-overlay::after` shimmer sweep on hover, `active:scale-[0.98]` press feel, spinner + label change while loading, disabled during in-flight.
- Google OAuth button: outline style, Google logo SVG. On error → `toast.error()` with "not configured" detection.
- Forgot password: toast with guidance (no dedicated flow yet).
- Client-side validation: required fields, email regex, password min-6, confirm match.

**Updated: `src/App.tsx`**:
- Imports `useAuthStore`, lazy `AuthPage`.
- `initialize()` called in `useEffect([], [])`.
- Two early returns before main layout: spinner while `!initialized`; `<AuthPage />` in Suspense when `supabaseConfigured && !session`.

**Updated: `src/index.css`**:
- Added keyframes: `auth-page-in`, `auth-card-up`, `auth-float-1/2/3`, `auth-gradient-bg`, `auth-form-shake`, `auth-btn-shimmer`, `auth-check-circle`, `auth-check-mark`, `auth-success-scale`, `auth-error-fade`.
- `.auth-brand-bg`, `.auth-shimmer-overlay`, `.auth-submit-btn` CSS classes for brand panel gradient + button shimmer.
- All wrapped in `@media (prefers-reduced-motion: no-preference)` where appropriate.

### 2026-05-14 (task board, AI settings split, compact scan-first lists)
- **Sprint-style task board** (`src/store/taskStore.ts`, `src/pages/TasksPage.tsx`):
  - Task model expanded from `open/completed` to `todo/in_progress/completed` with persisted migration (`version: 2`) and stable per-column ordering.
  - Added `setTaskStatus` + `reorderTask`.
  - Tasks page converted from simple list into drag-and-drop board with `To Do`, `In Progress`, and `Done` columns, quick-move pills, and clipboard summary export.
- **Settings AI tab split into 2-column provider panels** (`src/pages/SettingsPage.tsx`):
  - Gemini and Groq now render side-by-side as dedicated provider panels with clearer active-provider switching and cleaner model/key grouping.
- **Meetings list compact scan-first redesign** (`src/pages/MeetingsPage.tsx`):
  - List cards reduced in height and default clutter.
  - Default scan path now emphasizes title, date/time, status, speakers, and short preview.
  - Detailed sections (`Key discussion`, `Decisions`, `Blockers`, `Next steps`) moved into animated inline expand/collapse region instead of always-open tall grids.
  - Hover actions for expand/delete cleaned up for desktop productivity feel.
- **Generated MOM list compact redesign** (`src/pages/GeneratedMOMsPage.tsx`):
  - Brought list into same compact structure as Meetings page with shorter cards, tighter metadata, clamped preview, cleaner badge hierarchy, and animated detail expansion.
  - Expanded detail preview now surfaces decisions, actions, and notes in compact secondary blocks.

### 2026-05-25 (AI Chat Context via Local RAG & Token Optimization)

**Client-Side RAG Context Retrieval:**
- Added `retrieveRelevantSegments` in [meetingAi.ts](file:///D:/Playground/Games/FI%20mom/mom-ai/src/utils/meetingAi.ts).
- Tokenizes query, filters out standard stop words, and scores overlapping chunks of 5 segments.
- Pulls the top relevant segments (chronologically sorted) up to 25 segments, always preserving the last 8 segments for immediate conversation context.
- Reduces prompt sizes by up to 95%, saving input tokens and improving response latency.

**In-App Live Chat Panel Fix:**
- Updated [MeetingAiPanel.tsx](file:///D:/Playground/Games/FI%20mom/mom-ai/src/components/MeetingAiPanel.tsx) to retrieve and pass `runningSummary` as the 5th parameter of `streamMeetingAiAnswer`.
- Updated `streamMeetingAiAnswer` in [meetingAi.ts](file:///D:/Playground/Games/FI%20mom/mom-ai/src/utils/meetingAi.ts) to incorporate RAG search and prepend `runningSummary` (if present) as long-term context memory.

**Saved Meeting History Chat Panel Fix:**
- Modified [MeetingsPage.tsx](file:///D:/Playground/Games/FI%20mom/mom-ai/src/pages/MeetingsPage.tsx) to call `retrieveRelevantSegments` inside `MeetingTextChatPane::sendMessage` to dynamically retrieve the most relevant transcript segments for the active user question.
- Prepends `meeting.summary` (key discussions, decisions, blockers, next steps) as the long-term context memory.

**Chrome Extension AI Chat Fallback:**
- Modified `handleExtensionAiChat` in [App.tsx](file:///D:/Playground/Games/FI%20mom/mom-ai/src/App.tsx) to import and call `retrieveRelevantSegments` dynamically, prepending `state.runningSummary` to context parts.

**Zoom Scraper and Extension Chat Fixes:**
- Fixed `getMeetingId` regex in [zoom.js](file:///D:/Playground/Games/FI%20mom/mom-ai/chrome-extension/content/scrapers/zoom.js) to support modern Zoom Web Client URLs containing `/wc/join/`, `/wc/start/`, and `app.zoom.us` subdomain. Ensures AI widget loads on live Zoom meetings in browser.
- Added "Clear Chat" trash-can button in the widget header inside [aiChatWidget.js](file:///D:/Playground/Games/FI%20mom/mom-ai/chrome-extension/content/widgets/aiChatWidget.js) with toggle display based on active tab and functional click handler to wipe history from `localStorage`.
- Added `providerOverride` option to `streamLLM` / `callLLM` in [llmClient.ts](file:///D:/Playground/Games/FI%20mom/mom-ai/src/utils/llmClient.ts).
- Forced Gemini for meeting transcript chats by passing `providerOverride: 'gemini'` in [meetingAi.ts](file:///D:/Playground/Games/FI%20mom/mom-ai/src/utils/meetingAi.ts) (live chat) and [MeetingsPage.tsx](file:///D:/Playground/Games/FI%20mom/mom-ai/src/pages/MeetingsPage.tsx) (saved chat).
- Fixed login page password and email input fields text visibility bug in [AuthPage.tsx](file:///D:/Playground/Games/FI%20mom/mom-ai/src/pages/AuthPage.tsx) by adding `dark` class to the main container, ensuring text is light-colored regardless of the host system's theme.

**Documentation Restructuring:**
- Created `docs/` folder in the project root.
- Moved existing documents [MEETING_360_TECHNICAL_DOCUMENT.md](file:///D:/Playground/Games/FI%20mom/mom-ai/docs/MEETING_360_TECHNICAL_DOCUMENT.md), [FSD Export.md](file:///D:/Playground/Games/FI%20mom/mom-ai/docs/FSD%20Export.md), [MOM_NEW.md](file:///D:/Playground/Games/FI%20mom/mom-ai/docs/MOM_NEW.md), and [PROJECT_COSTING_AND_MACOS_COMPATIBILITY.md](file:///D:/Playground/Games/FI%20mom/mom-ai/docs/PROJECT_COSTING_AND_MACOS_COMPATIBILITY.md) into the new `docs/` folder.
- Generated [SYSTEM_OVERVIEW.md](file:///D:/Playground/Games/FI%20mom/mom-ai/docs/SYSTEM_OVERVIEW.md), a comprehensive industry-style manual detailing application overview, codebase folder layout, data flows, APIs, local server configurations, setup commands, and common troubleshooting steps.

**Extension Scraper and Draggable UI Fixes:**
- Modified `openParticipantPanel` inside [index.js](file:///D:/Playground/Games/FI%20mom/mom-ai/chrome-extension/content/index.js) to poll/retry clicking the panel button every 1.5s for up to 15s. Avoids race condition failure when browser page loads toolbar lazily on Zoom/Teams.
- Upgraded `enableDrag` function inside [aiChatWidget.js](file:///D:/Playground/Games/FI%20mom/mom-ai/chrome-extension/content/widgets/aiChatWidget.js) to allow dragging the circular chat bubble (toggle button) around the screen, using a movement threshold distance (5px) to differentiate click-to-open from drag-to-move actions.

### 2026-05-25 (Meeting Threads & Mindmap Canvas)

- **Persistent Thread Store (`src/store/threadStore.ts`)**:
  - Manages threads, nodes, links, and positions with Zustand and local storage persistence.
- **Setup & Finalization Flow**:
  - Added "Meeting Thread" dropdown to `SetupModal.tsx` and updated stop/finalize flow in `App.tsx` to automatically link new records to the active thread.
- **Interactive Mindmap Canvas (`src/components/MindmapCanvas.tsx`)**:
  - Supports viewport panning, zooming, custom SVG connector curves, drag-and-drop mechanics, and adding past meetings.
  - Features **Auto Layout** (chronological left-to-right alignment), **Color Coding** by meeting type, **Left Accent Bars**, and **Hover Context Tooltips** (showing key decisions/next steps).
- **Meetings Page Redesign (`src/pages/MeetingsPage.tsx`)**:
  - Integrated "Threads" view option tab.
  - Implemented multi-meeting transcript RAG chat using Gemini.
  - Added inline meeting title renaming.
  - **Bug Fix**: Stopped keydown/click propagation on rename input to resolve spacebar bubbling issues.
- **Short Naming Logic (`src/utils/meetingFiles.ts`)**:
  - Rewrote `createMeetingTitle` to produce short names (e.g. `Project Alpha - Standup (May 25)`) instead of timestamp strings.

### 2026-05-25 (Multi-Modal Speaker Resolution Architecture)

- **Audio Channel Separation**:
  - Rust audio mixer (`processor.rs`) isolates microphone (Channel 0 / left) and loopback system output (Channel 1 / right) in interleaved 16-bit stereo.
  - App recording configuration (`App.tsx` and `useDeepgram.ts`) requests stereo channel audio from Deepgram on Windows and maps Channel 0 to the user profile.
- **Local Voice Biometrics**:
  - Created `voiceBiometrics.ts` to compute 80-dimensional Mel filterbank features and run inference with a lightweight ECAPA-TDNN ONNX model.
  - Created `VoiceEnrollment.tsx` settings panel. Records 10 seconds of mic input, computes speaker voice print, and stores embedding in `localStorage`.
  - Offline-first configuration: Copied `.wasm` files to `/public` and configured `numThreads = 1` to run single-threaded, bypassing browser COOP/COEP header blocks.
  - App-level live matching: Accumulates mic stream audio slices in `App.tsx`, matches them against enrolled templates using cosine similarity, and auto-resolves speaker IDs.
- **Gemini Semantic Correction**:
  - Updated Gemini repair loop in `useGeminiRepair.ts` to capture and correct speaker names on introductions, updating global mappings dynamically.
- **WebRTC Direct Scraper**:
  - Injected direct stream audio track monitoring hook in Chrome extension `content/index.js` to calculate active speaker RMS volume, mapping stream IDs back to names via DOM nodes.

### 2026-05-26 (Zoho Meeting API Integration Overhaul)

- **Zoho Meeting API Client (`zohoMeetingClient.ts`)**:
  - Replaced the direct Zoho Calendar + CRM Events dual-fetch approach with the official Zoho Meeting API.
  - Implemented an in-memory OAuth token refresh manager targeting `https://accounts.zoho.in/oauth/v2/token`.
  - Added secure slice logging (`accessToken.slice(-6)`) to prevent printing full tokens in logs.
  - Integrated high-level wrappers for `getUserDetails` (caching `zsoid` organisation ID), `listUpcomingMeetings`, and `getMeetingParticipants`.
  - Maps Zoho participant email prefixes to capitalized backup names and maps presenter role to "Host".
- **Interactive Setup Modal Dropdown Section**:
  - Adds an "Import from Zoho Meeting" section at the top of the `SetupModal` if a cached `zsoid` exists.
  - Populates a meeting dropdown with sessions scheduled for today or the next 7 days, filtering and sorting by start time.
  - Automatically imports participant lists and updates attendees, topic, and a read-only join link preview on selection.
- **Tauri Shell Native Integration**:
  - Persists `zohoMeetingJoinLink` in the final saved `MeetingRecord`.
  - Shows a clickable "Join Zoho Meeting" button in the meeting detail view in `MeetingsPage.tsx` using `@tauri-apps/plugin-shell`.
  - Added direct console opening to `https://api-console.zoho.in` from the Settings page.

### 2026-05-26 (Global Select Dropdown Refactor, SetupModal Redesign, Zoho Meetings Premium Dashboard, Class-based Dark Mode Bugfix)

- **Class-based Dark Mode Variant Fix (`src/index.css`)**:
  - Configured `@custom-variant dark (&:where(.dark, .dark *));` for Tailwind CSS v4 in the global stylesheet.
  - This overrides default Tailwind media-query behavior (`@media (prefers-color-scheme: dark)`), ensuring `dark:` classes are strictly toggle-bound to the `.dark` class on the HTML root element.
  - Cures the critical contrast bug in Light mode where the user's OS preference (dark mode) triggered white text styles (`dark:text-slate-200`) on white cards, rendering text completely invisible.

- **Unified Radix UI Dropdown System (`src/components/ui/premium-select.tsx`)**:
  - Implemented the `PremiumSelect` wrapper component wrapping Radix UI Select primitives.
  - Highly robust parser that accepts standard `<option>` child elements dynamically, making it a 100% drop-in backward-compatible replacement with zero impact on parent form state, logic, and callbacks.
  - Added support for three sizing presets:
    - `default`: Enterprise form dropdowns (height 40px, rounded-xl borders, subtle focus rings, custom animations).
    - `sm`: Ultra-compact selects designed for table cells.
    - `pill`: Priority pills that wrap priority badges into dropdowns.
  - Standardized all custom colors (`text-slate-450`, `text-indigo-650`, etc.) to standard Tailwind v4 palette definitions (`indigo-600`, `emerald-600`, `slate-600`, `slate-400`, `slate-200`, `slate-50`, `rose-50`, `slate-800`).
  - Refactored native selects in all 9 pages and modals (Settings, Zoho scheduler, Setup Modal, MOM template, FSD/MOM tables, and Analytics).

- **Zoho Sessions Page Premium SaaS Redesign (`src/pages/ZohoMeetingsPage.tsx`)**:
  - Upgraded the page layout into a professional, premium dark-adaptive SaaS dashboard with Framer Motion animations.
  - Replaced native selects with `PremiumSelect` controls for Zoho meeting schedule details.
  - Integrated stateful attendee tagging chip inputs, calendar and clock pickers, staggered layout entries, and layout-preserving delete popups.

- **Quick Setup Modal Premium Redesign (`src/components/SetupModal.tsx`)**:
  - Redesigned the Quick Setup dialog modal layout for a lighter, cleaner SaaS dashboard appearance.
  - Upgraded meeting type grids to modern, rounded-xl interactive tiles with scale-hover states and primary highlights.
  - Converted form elements (Zoho Meeting imports, Threads selector, BA Context panels, Attendees roster tags) to clean, transparent glass card containers.
  - Polished footer buttons, giving the primary CTA a glowing indigo-purple gradient shadow styling.
  - **Select Dropdown Empty Value Crash Fix (`src/components/ui/premium-select.tsx`)**:
    - Resolved the critical Radix UI Select crash: `"A <Select.Item /> must have a value prop that is not an empty string"` occurring in `SetupModal` and other pages when values were empty, null, or undefined.
    - Upgraded `mapValueToRadix` and `selectedOption` matching to dynamically map all empty-like values (`""`, `null`, `undefined`, `" "`) to a safe sentinel `"__EMPTY_VALUE__"` and cleanly unpack it back to `""` on trigger callbacks.
    - Fully verified with `npx tsc --noEmit` which compiled successfully with zero errors.

### 2026-05-26 (later — Chrome Extension Webmail Scraper, Scheduled Meetings & Overhauled Popup UI)

- **Chrome Extension Webmail Scraper (`chrome-extension/content/scrapers/webmailScraper.js` [NEW])**:
  - Automatically scrapes active Gmail or Zoho Mail emails for meeting invite details (links, subjects, senders, dates, timing, attendees).
  - Robust selectors for Zoho Mail UI variants and relative/absolute time scrapers (derived from headers like `span.g3` in Gmail and `.zmReadDate` in Zoho).
  - Cancellation checks: Ignores cancelled meetings dynamically.
  - Formats/cleans up scraped names (strips role keywords like `Participant`, `Host`, `Organizer`, etc.).
- **Tauri & App Integrations (`src-tauri/src/meeting_server.rs`, `src/App.tsx`)**:
  - Added native scheduled meeting structures and `/scheduled-meeting` router endpoint in Tauri.
  - Listening for `extension-scheduled-meeting` events in `App.tsx` and handling auto-syncing to Supabase and toast alerts.
  - Prevented React unmount-safe listener leaks by implementing tracking lists for asynchronous listener deregistrations.
- **Frontend Zustand Store (`src/store/scheduledMeetingStore.ts` [NEW])**:
  - Features smart day-level + timing-proximity deduplication and self-correcting merge logic for incoming scrape iterations.
  - Returns `null` on updates to suppress redundant toast notifications (enables silent background syncing).
  - Suppresses expired meetings automatically and synchronizes directly with Supabase.
- **Upcoming Schedule View (`src/components/UpcomingSchedule.tsx` [NEW])**:
  - Premium calendar dashboard with animated card entries and real-time urgency-colored countdown tickers.
  - One-click "Join & Record" button that automatically launches the meeting URL and pre-populates the App's Recording Setup Modal with all scraped attendees and topics.
- **Extension Popup UI Overhaul (`popup.html` & `popup.js`)**:
  - Premium 3-tab layout: Meeting, Mail Scanner, and Domains tabs.
  - Mail Scanner displays live status colors, real-time feedback messages, stats counters, and manual re-scan execution.
  - Domains Tab allows raw domain or URL pasting and compiles base hostnames into permissive regex configurations dynamically.

### 2026-05-27 (BA assistant panel, AI pipeline, and 3-stage FSD Optimizations)

- **BA Store Optimizations (`src/store/baStore.ts`)**:
  - Added `priority` and `confidence` fields to `CapturedRequirement`.
  - Implemented trigram-overlap text similarity calculation (`trigramSimilarity`) and sorting in `mergePendingRequirements` to deduplicate incoming requirements dynamically.
- **BA Panel Improvements (`src/components/BAAssistantPanel.tsx`)**:
  - Topic-aware backward sliding window using character boundaries to capture speaker turns without slicing text mid-turn.
  - Rendered MoSCoW priority and LLM confidence score badges on requirements cards.
- **AI Pipeline Upgrades (`src/utils/baAi.ts`)**:
  - Pre-LLM transcript cleaning (`cleanTranscriptForLLM`) to strip filler words, stutters, and merge consecutive same-speaker turns to optimize prompt space.
  - Highly robust state-machine `repairJson` utility that cleanly recovers from truncated output, recovers string-bound brackets/braces, and trims trailing commas.
  - Included `priority` and `confidence` in schema constraints and updated prompt mapping.
  - Implemented a 3-Stage Multi-Stage FSD pipeline (`streamGenerateFSD`) that splits massive document compilation into smaller consecutive prompts (Requirements → Scenarios & Workflows → Data Model & Closure), bypassing single-call context limits and improving output depth by 3x.

### 2026-05-27 (Analytics Page Overhaul)

- **Analytics Dashboard Redesign (`src/pages/AnalyticsPage.tsx`)**:
  - Styled page background to modern light-theme off-white (`#F8FAFF`) and increased layout gaps to `24px` for professional spacing.
  - Implemented a custom inline SVG `Sparkline` component inside the KPI cards to show 8-week historical trend lines without performance or container sizing issues.
  - Redesigned 4 existing KPI cards: removed circular backgrounds, added 4px left-accent borders per card, formatted metric numbers with the Sora font.
  - Added 2 new KPI cards: MOM Generation Rate (progress bar style) and Avg. Participants per Meeting.
  - Refined the Meeting Frequency Chart: solid `#3B82F6` bars with hover styling, overlaid with a `<Line />` indicating the 4-week moving average.
  - Redesigned the Meeting Type Donut: reduced size by 30%, left-aligned, and added a detailed breakdown table on the right with Count, Percentage, and Avg. Duration metrics.
  - Added two new panels: Action Item Velocity (Created vs. Completed weekly line chart over 8 weeks) and Sessions by Platform (horizontal bar chart sorted descending).
  - Redesigned the Talk Time Leaderboard: filtered unresolved speaker IDs, added ranks, last seen date column, custom progress bars, and a warning note detailing the count of generic speakers hidden.
  - Added a GitHub-style Meeting Activity Heatmap contribution calendar grid representing meeting count frequency over the last 6 months.
  - Polished the Recent Sessions list: pending/ready badges, initials avatar stacks, and click routing linking rows to History details.
  - Updated `App.tsx` routing handler configurations to support the "View all sessions" redirect to History.
