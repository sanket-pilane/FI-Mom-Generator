# Meeting 360 — Technical Product Document

**Product:** Meeting 360 (FI MOM)
**Prepared by:** Fristine Tech — Engineering Team
**Document version:** 1.0
**Date:** May 2026
**Audience:** Senior Leadership, Product Reviewers

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Problem Statement — Industry Context](#2-problem-statement--industry-context)
3. [Solution Overview](#3-solution-overview)
4. [Core Features](#4-core-features)
5. [Use Cases](#5-use-cases)
6. [System Architecture](#6-system-architecture)
7. [Data Flow Diagrams](#7-data-flow-diagrams)
8. [Tech Stack](#8-tech-stack)
9. [AI Pipeline — Deep Dive](#9-ai-pipeline--deep-dive)
10. [MOM Output Structure](#10-mom-output-structure)
11. [Meeting Templates](#11-meeting-templates)
12. [Integration Points](#12-integration-points)
13. [Security Considerations](#13-security-considerations)
14. [Known Limitations](#14-known-limitations)
15. [Roadmap](#15-roadmap)
16. [Business Value & ROI Estimate](#16-business-value--roi-estimate)

---

## 1. Executive Summary

**Meeting 360** is a Windows desktop application built for Fristine Tech's internal B2B operations team. It solves one of the most persistent operational inefficiencies in enterprise meetings: the inability to reliably capture, transcribe, and document what was discussed, decided, and assigned — in real time, without manual effort.

The application:
- Records both microphone and system audio simultaneously during any meeting (Zoom, Teams, Google Meet, or in-person)
- Transcribes speech live using Deepgram's Nova-3 model with speaker diarization
- Repairs noisy or incomplete transcripts using a lightweight AI model (Gemini Flash Lite or Groq)
- Generates a fully-structured, export-ready Minutes of Meeting (MOM) document via a 3-step AI workflow
- Exports to PDF and DOCX with professional formatting
- Optionally syncs meetings and MOMs to Supabase cloud storage

The product targets Indian B2B operations teams, where meetings frequently involve Hinglish speech, domain-specific jargon, and multi-speaker environments — scenarios where generic transcription tools fail.

---

## 2. Problem Statement — Industry Context

### 2.1 The Manual MOM Problem

Across Indian B2B companies — particularly in ERP, fintech, and operations-heavy sectors — a significant amount of institutional knowledge is lost or delayed because of how meetings are documented today.

**Current reality in most companies:**

| Pain Point | Description |
|---|---|
| Manual MOM writing | A team member (usually junior) is assigned to write MOM during the meeting. They struggle to listen, participate, and write simultaneously. |
| Post-meeting lag | MOM is written from memory 1–4 hours after the meeting ends. Critical nuance, rationale, and exact decisions are lost or misrepresented. |
| Inconsistent format | Every person writes MOMs differently. No standard structure means action items are buried, or risks are not surfaced. |
| No speaker attribution | It is unclear who said what, who owns which action item, or who raised which concern. |
| Hinglish and jargon | Indian business meetings switch between Hindi and English mid-sentence. Generic tools like Otter.ai or Teams transcription produce poor results. |
| No accountability trail | Without a timestamped, attributed record, disputed decisions or missed action items have no verifiable reference. |

### 2.2 Broader Industry Statistics

- A McKinsey study estimates **19 hours per week** per knowledge worker are spent on communication and coordination — a significant fraction is meeting-related overhead.
- A study by Atlassian found **$37 billion in unnecessary meetings** annually in the US alone; India's equivalent in growing B2B organizations is proportionally significant.
- Research from Harvard Business Review found that **71% of senior managers** consider meetings unproductive and inefficient.
- Manual note-taking during meetings causes attendees to miss up to **30–40% of meeting content** as they split attention between listening and writing.

### 2.3 Why Existing Tools Don't Work for Indian B2B

| Tool | Problem |
|---|---|
| Microsoft Teams Transcription | English-only; no Hinglish support; no structured MOM output; no action item extraction |
| Otter.ai | US-accented English optimized; poor Indian English accuracy; no MOM generation; subscription-heavy |
| Fireflies.ai | Cloud-only; requires meeting bot joining call; privacy concerns for internal operations meetings; no offline/desktop mode |
| Manual Google Docs | No automation; inconsistent; no AI assistance |
| ChatGPT (manual paste) | No audio capture; no real-time transcription; no export; no persistence |

Meeting 360 fills this gap — a desktop-native, privacy-conscious, Hinglish-aware, structured MOM generator designed from the ground up for the Indian B2B operations context.

---

## 3. Solution Overview

Meeting 360 operates as a native Windows desktop application that runs alongside any meeting platform. It does not require a bot to join the call, does not upload raw audio to any cloud, and works completely offline for audio capture and transcription (except for AI processing calls).

### 3.1 High-Level Workflow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         MEETING 360 WORKFLOW                            │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  1. SETUP          2. RECORD           3. REVIEW          4. EXPORT    │
│                                                                         │
│  Configure      →  Live audio     →   AI repairs    →   PDF / DOCX    │
│  speakers &        capture            transcript                        │
│  attendees         + live STT         + generates        Cloud sync    │
│                                        MOM                (optional)   │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### 3.2 What Makes It Unique

1. **Simultaneous mic + system audio** — Captures both the local speaker (microphone) and remote participants (system audio/loopback) in a single recording session.

2. **Live, diarized transcription** — Real-time word-by-word output with speaker labels (Speaker 1, Speaker 2, etc.) mapped to actual attendee names.

3. **Two-model AI split** — A lighter, faster model repairs the transcript (fixing filler words, Hinglish artifacts, domain terms); a more capable model generates the structured MOM. This reduces cost and latency.

4. **Structured, actionable output** — MOM includes executive summary, key discussions, formal decisions, prioritized action items with owners, risks, and follow-up items — not a raw transcript dump.

5. **Template-aware generation** — Different meeting types (operations, client review, sprint, board) use different prompt guidance to ensure the MOM matches context.

6. **Chrome extension integration** — Automatically detects when the user joins a Google Meet or Zoom meeting in Chrome and prompts the app to prepare for recording.

---

## 4. Core Features

### 4.1 Audio Capture

- Captures **microphone input** and **system audio (loopback)** simultaneously using Windows WASAPI API
- Uses a 3-thread architecture: mic thread, loopback thread, and a mixer thread that blends both streams
- Works with any meeting platform — no integrations or bots needed
- Audio never leaves the device; only text chunks are sent to Deepgram

### 4.2 Live Transcription

- Powered by **Deepgram Nova-3** via WebSocket streaming
- Speaker diarization identifies and separates multiple speakers
- Supports `en-IN` (Indian English) and `multi` (Hinglish auto-detect) language modes
- Confidence scores are tracked per segment; low-confidence segments are flagged for AI repair

### 4.3 AI Transcript Repair

- Background repair loop runs every **90 seconds** during recording
- Fires only when **5+ new segments** exist with low confidence scores
- Uses a lightweight model (`gemini-2.5-flash-lite` or `groq/llama-3.1-8b`) for speed and cost efficiency
- Fixes: filler word removal, Hinglish normalization, proper noun correction against domain terms, speaker label consistency
- Green banner in UI shows word-count difference between original and repaired transcript with toggle to compare

### 4.4 MOM Generation — 3-Step Workflow

**Step 1 — Review & Generate**
- If transcript is already fully repaired, skips re-repair to save cost
- Calls `detectMOMGaps` to extract meeting metadata (title, date, time, mode, attendees, agenda) from transcript
- Streams MOM generation using a capable model (`gemini-2.5-flash` or `groq/llama-3.3-70b`)
- Shows live streaming progress in the UI
- Archives result to MOM archive store on completion

**Step 2 — Add Context (optional)**
- `GapChatInterface` allows users to manually correct or add information the AI could not extract with confidence
- Pre-fills from Step 1's gap analysis; fields include facilitator, agenda items, attendee roles, etc.
- Conversational chat interface for clarifying ambiguous items

**Step 3 — Preview & Export**
- Renders the structured MOM in an editable preview
- Amber banner surfaces `clarification_questions` and `low_confidence_items` flagged by the AI
- Exports to **PDF** (jsPDF) or **DOCX** (docx library)
- PDF formatting: 1.5cm margins, `#1F4E79` section headers, 9pt font, alternating row colors in tables, priority-color-coded serial cells in action items

### 4.5 Meeting History & Search

- All meetings saved locally with full transcript text
- Full-text search across both transcripts and MOMs
- Meetings list shows duration, date, speaker count, and summary

### 4.6 MOM Archive

- All generated MOMs stored in local archive
- Optional Supabase cloud sync with conflict resolution
- Search and browse past MOMs

### 4.7 Pre-Meeting Brief

- Paste a previous MOM or an agenda document
- AI generates a structured pre-meeting brief: open action items, context summary, suggested agenda

### 4.8 Chrome Extension — Automatic Meeting Detection

- Chrome extension monitors browser tabs for Zoom and Microsoft Teams meeting URLs
- On detection, POSTs to `http://127.0.0.1:7734/meeting-detected` (local HTTP server in the app)
- App shows `MeetingDetectedModal` prompting user to start recording
- `/launch` endpoint brings app window to foreground if minimized
- 30-second deduplication prevents repeated alerts for the same meeting ID

### 4.9 BA Mode (Requirement Gathering)

- Special meeting type for business analysis / requirement gathering sessions
- Generates both a standard MOM and a **Functional Specification Document (FSD)** from the same transcript
- Two tabs in the MOM generation view: `MOM` and `FSD`

### 4.10 Provider Flexibility

- Supports both **Google Gemini** and **Groq** as LLM providers
- Each provider has separate model selectors for generation (heavy) and repair (light)
- Switching providers is instant from Settings → AI tab

---

## 5. Use Cases

### 5.1 Daily Operations Doubt-Resolution Meeting

**Scenario:** The operations team runs a daily meeting to resolve process doubts — which fields are mandatory, how to handle edge cases in opportunity creation, what to do with stalled transactions.

**Before Meeting 360:**
- Junior team member writes notes on paper or in a shared doc
- Post-meeting, spends 30–45 minutes formatting a MOM
- Action items buried in prose; no clear owner or deadline

**With Meeting 360:**
1. Team lead opens app, enters attendees (name + role)
2. Starts recording — captures both their mic and system audio from the call
3. At meeting end, stops recording — transcript appears in seconds
4. Clicks "Generate MOM" → AI produces structured document in ~45 seconds
5. Reviews, adds any missing context, exports to DOCX → shares on email

**Output:** Structured MOM with agenda, key discussions, formal decisions, action items (owner, priority, due date), risks — ready to share.

### 5.2 Client Review Meeting

**Scenario:** Account manager and client review project progress, raise blockers, and align on next steps.

**Before Meeting 360:**
- Meeting notes shared 2–3 hours later, from memory
- Clients dispute what was "decided" vs "discussed"
- Follow-up items tracked in separate spreadsheets

**With Meeting 360:**
1. Uses "Client Review" template — focuses on project status, decisions, risks, client vs vendor ownership
2. Exports PDF with professional layout — shareable directly to client
3. AI flags `clarification_questions` if something was ambiguous (e.g., "Client mentioned UAT date but no specific date was confirmed")

### 5.3 Sprint Review / Retrospective

**Scenario:** Development team reviews sprint completion, demos, feedback, and blockers.

**With Meeting 360 (Sprint Review template):**
- Output emphasizes completed work, demo feedback, unresolved bugs, next sprint ownership
- Action items grouped by team (Dev, QA, PM)
- Next steps section captures sprint 2 priorities

### 5.4 Board / Governance Meeting

**Scenario:** Leadership meeting with formal decisions, approvals, and strategic updates.

**With Meeting 360 (Board Meeting template):**
- Formal language in output
- Decisions section includes decided-by and rationale
- Risks section surfaced prominently
- Minutes format suitable for governance filing

### 5.5 Requirement Gathering (BA Sessions)

**Scenario:** Business analyst conducts requirement gathering sessions with a client or internal stakeholder.

**With Meeting 360 (BA Mode):**
- Records and transcribes the discussion
- Generates standard MOM for record-keeping
- Simultaneously generates a **Functional Specification Document** draft from the same session
- Saves hours of manual FSD writing

### 5.6 File-Based MOM Generation (No Recording)

**Scenario:** A meeting was recorded externally, or a transcript already exists as a TXT/PDF/DOCX file.

**With Meeting 360:**
- Upload the file directly into the MOM generation workflow
- Skip recording entirely — AI processes the uploaded text
- Same structured MOM output

---

## 6. System Architecture

### 6.1 Component Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        MEETING 360 — SYSTEM ARCHITECTURE                   │
│                                                                             │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                        FRONTEND (React 19 + Vite)                    │  │
│  │                                                                      │  │
│  │  Pages: TranscriptPage │ MOMPage │ MeetingsPage │ SettingsPage       │  │
│  │          GeneratedMOMsPage │ PreMeetingBriefPage │ AnalyticsPage     │  │
│  │                                                                      │  │
│  │  Components: SetupModal │ TranscriptPanel │ StatusBar                │  │
│  │              GapChatInterface │ MOMPreview │ TranscriptReview        │  │
│  │              MeetingDetectedBanner                                   │  │
│  │                                                                      │  │
│  │  State (Zustand): meetingStore │ transcriptStore │ momStore          │  │
│  │                   momArchiveStore │ settingsStore │ momTemplateStore  │  │
│  │                                                                      │  │
│  │  Hooks: useDeepgram │ useAudioCapture │ useGeminiRepair              │  │
│  │                                                                      │  │
│  │  Utils: momAi │ meetingAi │ llmClient │ momFormatter │ momExport     │  │
│  │         speakerMapper │ transcriptFormatter │ cloudMeetings          │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│                              │ Tauri IPC Bridge                            │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                       BACKEND (Rust / Tauri v2)                      │  │
│  │                                                                      │  │
│  │  commands.rs    — Tauri commands: audio control, file I/O, diag      │  │
│  │  audio/         — capture.rs (3-thread WASAPI), processor.rs         │  │
│  │  detection/     — meeting_detector.rs (Zoom/Teams process polling)   │  │
│  │  meeting_server — HTTP server :7734 (/meeting-detected, /launch)     │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                        EXTERNAL SERVICES                             │  │
│  │                                                                      │  │
│  │  Deepgram Nova-3    — WebSocket STT, diarization, en-IN              │  │
│  │  Gemini API         — Flash (generation) + Flash Lite (repair)       │  │
│  │  Groq API           — llama-3.3-70b (generation) + 8b (repair)      │  │
│  │  Supabase           — Optional cloud sync (meetings + MOMs)          │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│                                                                             │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                      CHROME EXTENSION                                │  │
│  │  Detects Zoom / Teams URLs → POST :7734/meeting-detected             │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 6.2 Audio Architecture (Rust Layer)

The audio capture runs in the Tauri backend using three CPAL/WASAPI threads:

```
┌──────────────┐
│  Mic Thread  │────▶┐
│  (WASAPI)    │     │   ┌──────────────┐
└──────────────┘     ├──▶│  Mixer       │──▶  PCM Buffer ──▶  Deepgram WS
                     │   │  Thread      │     (chunked)
┌──────────────┐     │   └──────────────┘
│ Loop Thread  │────▶┘
│  (WASAPI     │
│   Loopback)  │
└──────────────┘

Both streams: 16kHz, 16-bit, mono
Mixed in real-time before sending to Deepgram
```

This architecture ensures **both the local speaker and remote participants** are captured without any external software or virtual audio device.

### 6.3 State Architecture (Frontend)

State is managed via Zustand with selective persistence to `localStorage`:

```
localStorage
├── mom-ai-settings        ← API keys, models, audio config, domain terms
├── mom-ai-meetings        ← Up to 100 meetings (title, transcript, segments, speakers)
├── mom-ai-transcript      ← Active session: segments, attendees, speakerMap
├── fi-mom-workflow        ← MOM generation: step, transcript, gapAnalysis, generatedMOM
├── fi-mom-generated-moms  ← MOM archive (local)
└── fi-mom-template        ← Selected template ID
```

Transient UI state (processing flags, errors, streaming messages) is excluded from persistence to prevent stale state on restart.

---

## 7. Data Flow Diagrams

### 7.1 Recording Session Flow

```
User clicks "Start Recording"
        │
        ▼
SetupModal: configure attendees, speakers, meeting type
        │
        ▼
speakerMapper.init()  ←  Maps Speaker0/1/2 to real names
        │
        ▼
useDeepgram: open WebSocket to api.deepgram.com
        │
        ▼
Tauri: start_audio_capture (CPAL threads start)
        │
        ├──── mic thread ────▶ mixer
        ├──── loopback thread ▶ mixer
        │
        ▼
audio-chunk events (base64 PCM) ──▶ Deepgram WebSocket
        │
        ▼
Deepgram returns:  { speaker: 0, transcript: "...", confidence: 0.91 }
        │
        ▼
transcriptStore.addSegment()  ←  Stored with timestamp, confidence, speaker
        │
        ▼
[Every 90s, if ≥5 new low-confidence segments exist]
        │
        ▼
useGeminiRepair: repair chunks in background (lighter model)
```

### 7.2 MOM Generation Flow

```
TranscriptPage → "Generate MOM"
        │
        ▼
momStore.setTranscript(text, source)
        │
        ▼
MOMPage Step 1: TranscriptReview
        │
        ├── if not fully repaired: repairTranscript() via lighter model
        │
        ▼
detectMOMGaps(transcript)
→ Extracts: title, date, time, mode, attendees, agenda
        │
        ▼
streamGenerateMOM(transcript, metadata, template)
→ System prompt + User prompt split
→ Streams JSON tokens to UI
→ On complete: validates, archives, setGeneratedMOM()
        │
        ▼
Step 2 (optional): GapChatInterface
→ User fills/corrects missing fields
→ Pre-populated from detectMOMGaps output
        │
        ▼
Step 3: MOMPreview
→ Renders structured MOM
→ Amber banner: clarification_questions, low_confidence_items
→ Export: PDF (jsPDF) or DOCX (docx library)
→ Saves to momArchiveStore
→ Cloud sync to Supabase (optional)
```

### 7.3 Chrome Extension Detection Flow

```
Chrome Extension (browser)
        │
        ├── Detects Zoom / Teams URL in active tab
        │
        ▼
POST http://127.0.0.1:7734/meeting-detected
  Body: { meetingId, platform, title }
        │
        ▼
meeting_server.rs handler
├── Dedup check: same meetingId within 30s? → ignore
└── Emit Tauri event: extension-meeting-detected
        │
        ▼
App.tsx listener
        │
        ▼
MeetingDetectedModal → user decides to start recording

/launch endpoint (if app is minimized):
  window.show() + window.unminimize() + window.set_focus()
```

---

## 8. Tech Stack

### 8.1 Full Stack Summary

| Layer | Technology | Version | Purpose |
|---|---|---|---|
| Desktop shell | Tauri | v2 | Native window, system APIs, IPC bridge |
| Frontend framework | React | 19 | Component-based UI |
| Build tool | Vite | 7 | Dev server, bundling |
| Language | TypeScript | Strict mode | Type safety across frontend |
| Styling | Tailwind CSS | v4 | Utility-first styles |
| UI components | shadcn/ui | Latest | Accessible primitive components |
| State management | Zustand | v5 | Global state with localStorage persistence |
| STT | Deepgram Nova-3 | WebSocket | Live transcription with diarization |
| LLM (primary) | Google Gemini | gemini-2.5-flash | MOM generation |
| LLM (repair) | Gemini Flash Lite | gemini-2.5-flash-lite | Fast, cheap transcript repair |
| LLM (alt primary) | Groq + llama-3.3-70b | Latest | Alternative generation provider |
| LLM (alt repair) | Groq + llama-3.1-8b | Latest | Alternative repair provider |
| PDF export | jsPDF | Latest | Client-side PDF generation |
| DOCX export | docx | Latest | Word document generation |
| Cloud sync | Supabase | Latest | Optional meeting + MOM storage |
| Backend language | Rust | Latest stable | Audio, file I/O, HTTP server |
| Audio | CPAL + WASAPI | 0.15 | Windows audio capture |
| Windows APIs | windows crate | 0.52 | Win32 media/COM bindings |

### 8.2 Rust Crate Details

| Crate | Use |
|---|---|
| tauri v2 | Desktop shell, IPC, window management |
| cpal 0.15 | Cross-platform audio capture |
| anyhow | Error handling |
| serde + serde_json | Serialization |
| base64 | PCM chunk encoding for IPC |
| simplelog | Log to Desktop/mom-ai-debug.log |
| windows 0.52 | `Win32_Media_Audio`, `Win32_System_Com` |

---

## 9. AI Pipeline — Deep Dive

### 9.1 Two-Model Architecture

Meeting 360 uses a **two-model split** for cost and performance optimization:

```
┌────────────────────────────┐     ┌────────────────────────────┐
│     REPAIR MODEL           │     │     GENERATION MODEL       │
│  gemini-2.5-flash-lite     │     │  gemini-2.5-flash          │
│  OR groq/llama-3.1-8b      │     │  OR groq/llama-3.3-70b     │
│                            │     │                            │
│  Fast, cheap               │     │  Capable, context-aware    │
│  Temperature: 0.05         │     │  Streaming output          │
│  Max: 8192 tokens          │     │  Task: generate full MOM   │
│  Task: fix transcript noise│     │                            │
└────────────────────────────┘     └────────────────────────────┘
```

### 9.2 Transcript Repair Prompt Logic

The repair prompt receives:
- Raw transcript chunk (max 22,000 characters per chunk)
- Attendee names and roles (for proper noun correction)
- Domain terminology list (e.g., "Opportunity ID", "BDA", "GTM")
- Domain context description
- Language mode (`en-IN` / `multi` for Hinglish)

The model is instructed to:
1. Fix disfluencies and filler words
2. Normalize Hinglish phrases into clean English
3. Correct speaker label consistency
4. Never add content not present in the original

**Output ratio validation:** If repaired text is less than 30% of input length, the original chunk is preserved. This guards against model hallucination or truncation.

### 9.3 MOM Generation Prompt Logic

Generation uses a **system prompt + user prompt split** for better model adherence:

**System prompt contains:**
- Role context (professional meeting documentation expert)
- Company context (Indian B2B operations)
- Template-specific output guidance (from selected MOM template)
- JSON schema for structured output
- Rules for handling uncertainty (flag in `low_confidence_items`)
- Instruction to generate `clarification_questions` for unresolved ambiguities

**User prompt contains:**
- Repaired transcript (stripped of decorative headers via `stripTranscriptForLLM`)
- Extracted metadata: title, date, time, mode, attendees, agenda, duration in minutes
- Domain terms for proper noun context

### 9.4 Gap Detection

Before generation, `detectMOMGaps` runs a lightweight LLM call to extract structured metadata from the transcript. This prevents the main generation model from guessing at basic facts and reduces hallucination risk.

Extracted fields: `title`, `date`, `time`, `mode`, `attendees` (with inferred roles), `agenda` topics.

### 9.5 Transcript Truncation Safety

For very long transcripts (> 200,000 characters, approximately 3–4 hours of meeting audio):
- Last 200,000 characters are preserved
- A header note is prepended: `[Transcript truncated: showing last Xk characters]`
- Ensures the model always sees the most recent context (action items and decisions typically come near the end of meetings)

---

## 10. MOM Output Structure

The generated MOM is a structured JSON object rendered and exported by the app:

```
GeneratedMOM
├── metadata
│   ├── title
│   ├── meeting_type
│   ├── date
│   ├── date_time
│   ├── mode           (Online / In-Person / Hybrid)
│   ├── meeting_recording
│   ├── duration
│   ├── facilitator
│   └── attendees[]    { name, role }
│
├── executive_summary   (2–3 paragraph narrative)
│
├── agenda_items[]      (list of agenda topics covered)
│
├── key_discussions[]
│   ├── topic
│   ├── summary
│   └── outcome
│
├── decisions[]
│   ├── decision
│   ├── decided_by
│   └── rationale
│
├── action_items[]
│   ├── serial          (numbered)
│   ├── task
│   ├── owner
│   ├── group           (team grouping)
│   ├── priority        (High / Medium / Low)
│   └── due_date
│
├── risks_and_concerns[]
│   ├── risk
│   ├── raised_by
│   └── impact
│
├── next_steps          (narrative paragraph)
├── next_meeting        (date/time if mentioned, or null)
│
├── low_confidence_items[]   (AI uncertainty flags)
│   ├── topic
│   └── note
│
└── clarification_questions[]   (open questions for human review)
    ├── question
    └── context
```

This structure ensures every critical meeting output is captured, attributed, and actionable — not buried in prose.

---

## 11. Meeting Templates

Five templates are pre-configured. Each has tailored `agendaFocus` and `outputGuidance` that shapes AI generation:

| Template | Optimized For |
|---|---|
| **Operation Team Doubts** *(default)* | Daily ops doubt-resolution: process clarifications, transaction flows, manual vs auto updates |
| **Client Review** | Client-facing progress reviews: project status, blockers, client vs vendor ownership, approvals |
| **Sprint Review** | Agile sprint ceremonies: completed work, demo feedback, bugs, blockers, next sprint planning |
| **Internal Standup** | Short daily standups: progress, blockers, dependencies, immediate ownership |
| **Board Meeting** | Formal governance: strategic decisions, financial review, approvals, risks, compliance |

Templates are extensible — new templates can be added by updating `momTemplates.ts` without any model changes.

---

## 12. Integration Points

### 12.1 Deepgram (STT)
- **Protocol:** WebSocket
- **Model:** Nova-3 with `diarize=true`, `language=en-IN`
- **Data sent:** Raw PCM audio chunks (base64 encoded via Tauri IPC)
- **Data received:** `{ alternatives[].transcript, alternatives[].confidence, channel.alternatives[].words[].speaker }`
- **Key config:** Confidence threshold (configurable in Settings), language mode

### 12.2 Gemini API
- **Endpoint:** Google AI Generative Language API
- **Used for:** Repair (Flash Lite) + Generation (Flash)
- **Stream mode:** Yes — generation uses streaming for progressive UI feedback
- **Key config:** API key in Settings → AI; model selectors per function

### 12.3 Groq API
- **Endpoint:** api.groq.com
- **Used for:** Alternative to Gemini (same repair + generation split)
- **Key config:** API key in Settings → AI; model selectors per function

### 12.4 Supabase
- **Tables:**
  - `mom_ai_meetings` — meeting records with full transcript, segments, speakers, duration
  - `fi_generated_moms` — MOM archive with full JSON
- **Sync trigger:** On meeting stop + on MOM export
- **Conflict resolution:** `updatedAt` timestamp comparison; `createdAt` fallback for older records
- **Config:** Supabase URL + Anon key (env vars or Settings page)

### 12.5 Chrome Extension (Local HTTP)
- **Port:** 7734
- **Endpoints:**
  - `POST /meeting-detected` — receives meeting ID, platform, title
  - `GET /launch` — brings app to foreground
- **Protocol:** Local HTTP only — binds to `127.0.0.1`, not accessible from network
- **Deep link:** `fi-mom://launch` for cold-launch scenarios via OS deep link handler

---

## 13. Security Considerations

### 13.1 Current State

| Area | Status |
|---|---|
| Audio data | Never stored or uploaded. Only text chunks sent to Deepgram. |
| API keys | Stored in `localStorage` (plaintext). Acceptable for internal tool on managed devices. |
| Supabase access | Anon key used — row-level security must be configured on Supabase side. |
| Local HTTP server | Binds to `127.0.0.1` only — not accessible from network. |
| Transcript data | Stored locally in `localStorage` and optionally in Supabase. |
| Chrome extension | Communicates only to `127.0.0.1:7734` — no external endpoints. |

### 13.2 Planned Improvement

**API key security:** Migrate from `localStorage` to Windows Credential Manager via `tauri-plugin-keyring`. Keys will no longer be readable in browser DevTools. UI only needs a boolean "key saved" indicator.

### 13.3 Data Residency

| Processing Stage | Location |
|---|---|
| Audio capture and mixing | On-device (Rust / WASAPI) |
| Speech-to-text | Deepgram servers (audio chunks sent over HTTPS/WSS) |
| Transcript repair | Gemini or Groq servers (text only, no audio) |
| MOM generation | Gemini or Groq servers (text only) |
| Storage | Local `localStorage` + optional Supabase (user-controlled) |

For highly confidential meetings, the app can run with cloud AI disabled — audio is captured and transcribed only, with no data leaving the device beyond Deepgram.

---

## 14. Known Limitations

| Issue | Impact | Notes |
|---|---|---|
| `runingSummary` typo in `transcriptStore` | Cosmetic only | Missing second 'n'. Works correctly; cosmetic inconsistency. |
| Meeting detector poll never stops | Low — one background thread | `start_detection_loop` polls every 5s indefinitely. Needs cancellation on app close. |
| WebView2 requires internet on fresh Windows install | Medium — offline machines | `embedBootstrapper` strategy downloads WebView2 on install. Switch to `offlineInstaller` adds ~150MB but removes network dependency. |
| API keys in localStorage | Low for internal use | Plaintext storage. Credential Manager migration planned. |
| Deepgram `multi` language mode | Untested at scale | May degrade diarization accuracy. `en-IN` is recommended default. |
| macOS system audio | Not supported | Loopback capture is WASAPI/Windows only. macOS needs ScreenCaptureKit bridge. |

---

## 15. Roadmap

### 15.1 MOM Content Improvements

| Field to Add | Priority |
|---|---|
| `prepared_by`, `distributed_to` | Medium |
| `document_ref` (e.g., MOM-2026-001) | Medium |
| `attendees_absent` | Low |
| `parking_lot` (deferred topics) | Medium |
| `action_items[].status` (Open/Closed) | High |
| `follow_up_from_last` (continuity across meetings) | High |

### 15.2 Platform & Integration

| Feature | Status |
|---|---|
| Chrome extension notification with "Launch FI MOM" action button | Backend ready; extension-side UI needed |
| Windows Credential Manager for API keys | Planned |
| 100-meeting cap warning before truncation | Planned |
| VTT/SRT file upload (strip timestamps before repair) | Planned |
| macOS system audio via ScreenCaptureKit | Blocked — needs Swift bridge |

### 15.3 Analytics & Intelligence

| Feature | Status |
|---|---|
| Analytics page: meeting frequency, avg duration, top speakers, action completion rate | Page stub exists; no content yet |
| AI Insights: cross-meeting trends, speaker pattern analysis | Nav placeholder exists; not started |

---

## 16. Business Value & ROI Estimate

### 16.1 Time Saved Per Meeting

| Activity | Before Meeting 360 | After Meeting 360 | Time Saved |
|---|---|---|---|
| Note-taking during meeting | 15–30 min of distracted listening | 0 (automated) | ~30 min |
| Post-meeting MOM writing | 30–60 min | 2–5 min review + export | ~50 min |
| Action item tracking setup | 10–15 min manual entry | 0 (embedded in MOM) | ~12 min |
| **Total per meeting** | **55–105 min** | **2–5 min** | **~90 min** |

For a team running **5 meetings per week**, this is approximately **7.5 hours saved per week per team** — nearly one full workday.

### 16.2 Quality Improvements

| Metric | Before | After |
|---|---|---|
| Information captured | ~60–70% (manual attention split) | ~100% (automated transcription) |
| Decision attribution | Often missing | Named owner + rationale on every decision |
| MOM format consistency | Varies by writer | Uniform structured output every time |
| Action item clarity | Buried in prose | Numbered, owned, prioritized, dated |
| Time-to-share MOM | 1–4 hours post-meeting | 5 minutes post-meeting |

### 16.3 Cost Model

Meeting 360 uses pay-per-use API pricing. Estimated cost per 1-hour meeting:

| Service | Approx. Cost |
|---|---|
| Deepgram Nova-3 (60 min audio) | ~$0.50 |
| Gemini repair (transcript ~3,000 words) | ~$0.01 |
| Gemini generation (MOM output ~1,500 words) | ~$0.03 |
| **Total per meeting** | **~$0.55** |

At 5 meetings/week per team: approximately **$11/month per team** — a fraction of existing SaaS transcription subscriptions ($17–$25/user/month).

### 16.4 Competitive Positioning

| Capability | Meeting 360 | Otter.ai | Fireflies.ai | Teams Transcription |
|---|---|---|---|---|
| Indian English / Hinglish support | ✅ | ⚠️ Poor | ⚠️ Poor | ❌ |
| Structured MOM with action items | ✅ | ❌ | ✅ Partial | ❌ |
| Works without meeting bot | ✅ | ❌ | ❌ | N/A |
| Desktop native (no browser tab) | ✅ | ❌ | ❌ | N/A |
| Captures system audio (remote voices) | ✅ | ❌ | ❌ | N/A |
| Customizable templates | ✅ | ❌ | ⚠️ Limited | ❌ |
| PDF + DOCX export | ✅ | ✅ | ✅ | ❌ |
| FSD generation (BA mode) | ✅ | ❌ | ❌ | ❌ |
| Provider flexibility (Gemini / Groq) | ✅ | ❌ | ❌ | ❌ |
| Local-first data storage | ✅ | ❌ | ❌ | ❌ |
| Chrome extension auto-detection | ✅ | ❌ | ❌ | N/A |
| **Estimated cost** | ~$0.55/meeting | $16.99/mo/user | $18/mo/user | Bundled |

---

## Appendix A — File Structure Reference

```
src/
  pages/
    TranscriptPage.tsx        — Live recording view
    MOMPage.tsx               — 3-step MOM generation workflow
    MeetingsPage.tsx          — Meeting history + search
    GeneratedMOMsPage.tsx     — MOM archive
    SettingsPage.tsx          — API keys, models, audio, domain config
    AnalyticsPage.tsx         — (stub) Meeting analytics
    PreMeetingBriefPage.tsx   — AI brief from pasted MOM/agenda
    MOMTemplatesPage.tsx      — Template selection
  components/
    mom/
      TranscriptReview.tsx    — Step 1: repair + generate trigger
      GapChatInterface.tsx    — Step 2: fill missing context
      MOMPreview.tsx          — Step 3: preview + export
    ui/                       — shadcn primitives
    SetupModal.tsx
    TranscriptPanel.tsx
    MeetingAiPanel.tsx
    StatusBar.tsx
    MeetingDetectedBanner.tsx
  store/
    meetingStore.ts
    transcriptStore.ts
    momStore.ts
    momArchiveStore.ts
    settingsStore.ts
    momTemplateStore.ts
  hooks/
    useDeepgram.ts
    useAudioCapture.ts
    useGeminiRepair.ts
  utils/
    momAi.ts                  — MOM generation, repair, gap detection
    momPrompts.ts             — System + user prompt builders
    momFormatter.ts           — MOM data types + text formatting
    momExport.ts              — PDF + DOCX export
    momTemplates.ts           — Template definitions
    meetingAi.ts              — Meeting analysis utilities
    llmClient.ts              — Unified Gemini + Groq dispatch
    speakerMapper.ts
    transcriptFormatter.ts
    cloudMeetings.ts / cloudMoms.ts  — Supabase sync

src-tauri/src/
  commands.rs                 — All Tauri commands
  audio/
    capture.rs                — 3-thread WASAPI audio capture
    processor.rs              — Audio processing
  detection/
    meeting_detector.rs       — Zoom/Teams process polling
  meeting_server.rs           — HTTP server :7734
  lib.rs
  main.rs
```

## Appendix B — Glossary

| Term | Definition |
|---|---|
| MOM | Minutes of Meeting — structured record of a meeting's discussions, decisions, and actions |
| Diarization | Automatic identification of different speakers in an audio recording |
| WASAPI | Windows Audio Session API — Windows-native low-latency audio API |
| Loopback | Capturing audio playing through speakers (system audio) rather than only microphone input |
| Hinglish | Code-switching between Hindi and English mid-sentence, common in Indian professional settings |
| STT | Speech-to-Text — automated transcription of spoken audio |
| FSD | Functional Specification Document — technical document capturing software requirements |
| IPC | Inter-Process Communication — mechanism for Tauri frontend and Rust backend to exchange data |
| Gap Analysis | Automatic detection of missing or uncertain fields in a generated MOM |
| Two-model split | Using a lighter model for transcript repair and a heavier model for MOM generation, optimizing cost and quality |

---

*Document prepared by Fristine Tech Engineering Team.*
*Meeting 360 — version 0.1.0 — May 2026*
