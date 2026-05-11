# MOM AI — Complete Implementation Guide

This document is a reference for Claude Code (or any developer) to implement an identical MOM (Minutes of Meeting) generation application from scratch in another project.

---

## Architecture Overview

```
Browser (Next.js 14)
    │
    ├─ /api/* (Next.js Route Handlers — thin proxies)
    │         └─ forwards to http://localhost:3001
    │
    └─ ws://localhost:3001/ws/voice (WebSocket — Gemini Live proxy)

Backend (Node.js + Express — port 3001)
    ├─ routes/session.js       → session CRUD
    ├─ routes/context.js       → chat-based context intake
    ├─ routes/transcript.js    → POST /api/transcript/repair
    ├─ routes/mom.js           → POST /api/mom/generate
    ├─ routes/export.js        → POST /api/export/:format
    ├─ routes/live.js          → live mode helper routes
    ├─ websocket/live-proxy.js → Gemini Live 4-phase WS proxy
    └─ agents/
        ├─ context-agent.js        → chat context intake (5 questions)
        ├─ live-context-agent.js   → system prompt for Live WS phase 1
        ├─ repair-agent.js         → transcript repair
        ├─ mom-agent.js            → MOM JSON generation
        ├─ export-agent.js         → DOCX + PDF generation
        └─ transcript-analysis.js  → quality analysis + clarification questions
```

**Two modes:**
- **Manual mode** — user pastes/uploads transcript text, chats with context agent (text), then pipeline runs repair → generate.
- **Live mode** — WebSocket to Gemini Live handles 4 phases: context gathering via voice, live transcription, post-meeting clarification, then repair → generate.

---

## Environment Variables

```env
GEMINI_API_KEY=          # from aistudio.google.com — required for Gemini
GROQ_API_KEY=            # optional — Groq fallback
LLM_MODEL=gemini-3.1-flash-lite-preview   # or groq://<model-name>
NEXT_PUBLIC_API_URL=http://localhost:3001
PORT=3001
NODE_ENV=development
```

**LLM_MODEL resolution logic** (`backend/llm-client.js`):
- `gemini/<model>` or bare `gemini-*` name → Gemini via `@google/generative-ai`
- `groq/<model>` → Groq via OpenAI-compatible REST API
- Defaults to Gemini if neither prefix matches a Groq pattern

---

## Backend Package Dependencies

```json
{
  "dependencies": {
    "@google/generative-ai": "^0.x",
    "cors": "^2.x",
    "docx": "^8.x",
    "dotenv": "^16.x",
    "express": "^4.x",
    "express-rate-limit": "^7.x",
    "pdfkit": "^0.15.x",
    "uuid": "^9.x",
    "ws": "^8.x"
  }
}
```

---

## Frontend Package Dependencies

```json
{
  "dependencies": {
    "mammoth": "^1.x",     // .docx file reading on client
    "next": "14.x",
    "react": "^18.x",
    "react-dom": "^18.x"
  }
}
```

---

## The LLM Client (`backend/llm-client.js`)

Central utility. Both repair and MOM agents call `generateText()`.

```js
// Config object shape:
{
  systemInstruction: string,   // system prompt
  userMessage: string,         // current user turn
  history: Array<{             // prior turns (optional)
    role: 'user' | 'model',
    parts: [{ text: string }]
  }>,
  responseMimeType: 'application/json' | undefined,  // forces JSON mode
  maxOutputTokens: number | undefined,
}
```

**Gemini path:** Uses `GoogleGenerativeAI.getGenerativeModel()`, passes `systemInstruction` in constructor, `contents` array with history + user message.

**Groq path:** Converts history to OpenAI message format (`role: 'assistant'` instead of `'model'`), posts to `https://api.groq.com/openai/v1/chat/completions`, uses `response_format: { type: 'json_object' }` when JSON is requested.

---

## Agent 1 — Context Agent (`backend/agents/context-agent.js`)

**Purpose:** Collect meeting context via 5-question conversational chat before processing.

**How it works:**
1. System prompt instructs model to ask exactly 5 questions one-at-a-time.
2. After all 5 answered, model emits `CONTEXT_COMPLETE:{...json...}` on a new line.
3. `chatContextTurn()` calls `generateText()` with accumulated history.
4. Response is scanned for the `CONTEXT_COMPLETE:` marker. If found → `done: true`, JSON parsed.
5. Marker + JSON is stripped from the visible message shown to user.

**Context JSON shape:**
```json
{
  "meeting_type": "sprint | board | client | hr | general | ...",
  "topic": "string",
  "attendees": [{ "name": "string", "role": "string" }],
  "domain_terms": ["string"],
  "domain": "BFSI | Product | Legal | Healthcare | HR | General",
  "language": "English | Hindi | Hinglish | Tamil | Marathi | Mixed | Other"
}
```

**API route:** `POST /api/context/chat`
- Body: `{ session_id, message, history }`
- Response: `{ done, message, context, history }`

**`getOpeningMessage()`** — call on session start to get the first AI question without any user input. Sends a fixed greeting to the model and returns its first question.

---

## Agent 2 — Repair Agent (`backend/agents/repair-agent.js`)

**Purpose:** Fix raw transcript before MOM generation — fills [inaudible], fixes names, removes filler words, adds speaker labels.

**Input:**
```js
repairTranscript(rawTranscript: string, context: ContextObject)
```

**How it works:**
1. Formats context into readable string: meeting type, topic, attendees, domain terms, clarification answers.
2. Sends system prompt + `{ context + raw transcript }` to `generateText()`.
3. Returns `{ repaired_transcript: string, changes_count: number }`.
4. `changes_count` is a naive word-diff count (not semantic) — used for UI display only.

**Key system prompt rules:**
- Never add information not implied by context.
- Mark uncertain corrections as `[?word?]`.
- Preserve Hindi/Hinglish/regional language as-is (no translation).
- If timestamps present, preserve them.
- Return ONLY the repaired transcript, no preamble.

**API route:** `POST /api/transcript/repair`
- Body: `{ session_id, raw_transcript, context }`
- Response: `{ session_id, repaired_transcript, changes_count }`

---

## Agent 3 — MOM Agent (`backend/agents/mom-agent.js`)

**Purpose:** Generate structured MOM JSON from the repaired transcript.

**Input:**
```js
generateMOM(transcript: string, context: ContextObject)
```

**How it works:**
1. Formats context (same helper as repair agent).
2. Sends system prompt + `{ context + transcript }` to `generateText()` with `responseMimeType: 'application/json'`.
3. Strips markdown fences if model wraps JSON in ```json ... ```.
4. If attendees missing from output but present in context, merges them in.
5. Returns `{ mom: MOMObject }`.

**MOM JSON schema** (exact structure the prompt demands):
```json
{
  "metadata": {
    "title": "string",
    "meeting_type": "string",
    "date": "string | null",
    "date_time": "string | null",
    "mode": "in-person | online | hybrid | location | null",
    "meeting_recording": "URL | null",
    "duration": "string | null",
    "facilitator": "string | null",
    "attendees": [{ "name": "string", "role": "string" }]
  },
  "executive_summary": "2-3 sentence overview",
  "agenda_items": ["string"],
  "key_discussions": [
    { "topic": "string", "summary": "string", "outcome": "string" }
  ],
  "decisions": [
    { "decision": "string", "decided_by": "string", "rationale": "string | null" }
  ],
  "action_items": [
    {
      "task": "string",
      "owner": "string",
      "group": "team/company/dept or owner name",
      "due_date": "string | null",
      "priority": "high | medium | low"
    }
  ],
  "risks_and_concerns": ["string"],
  "next_steps": "string",
  "next_meeting": "string | null",
  "low_confidence_items": [{ "item": "string", "reason": "string" }],
  "clarification_questions": [{ "question": "string", "context": "string" }]
}
```

**Critical accuracy rules from system prompt:**
- Never invent decisions, action owners, due dates, attendee names, budgets, or dates.
- Only mark something as "decided" if transcript has explicit confirmation language ("yes", "agreed", "confirmed", "we will", "it's decided").
- `agenda_items`: populate only if an explicit agenda was stated — otherwise `[]`.
- `clarification_questions`: only populate when crucial context is missing for important decisions/action items.
- `action_items.group`: used by export to group actions under "Action items for \<group\>" sections.
- If clarification_answers provided in context, they take highest priority over transcript ambiguity.

**API route:** `POST /api/mom/generate`
- Body: `{ session_id, transcript, context }`
- Response: `{ session_id, mom }`

---

## Agent 4 — Export Agent (`backend/agents/export-agent.js`)

**Purpose:** Convert MOM JSON → downloadable DOCX or PDF.

**Packages:** `docx` (npm) for Word, `pdfkit` for PDF.

**Document structure (both formats):**

```
┌─────────────────────────────────────┐
│ Meeting Details (blue header row)   │
│ Meeting Title          | <value>    │
│ Meeting date and time  | <value>    │
│ Mode                   | <value>    │
│ Meeting Recording      | <link>     │
│ Meeting attendees      | <value>    │
│ Agenda                 | <value>    │
├─────────────────────────────────────┤
│ Points Discussed (blue header row)  │
│ <topic>      | <summary + outcome>  │
│ Decisions    | <decisions list>     │
│ Next Steps   | <next_steps>         │
├─────────────────────────────────────┤
│ Action items for <Group1>           │
│ 1 | <task, owner, due, priority>    │
│ 2 | ...                             │
├─────────────────────────────────────┤
│ Action items for <Group2>           │
│ ...                                 │
└─────────────────────────────────────┘
```

**DOCX specifics:**
- Landscape A4, 2-column table spanning full page width.
- Blue (`#0B5D99`) header rows with white bold text.
- Uses `docx` library: `Table`, `TableRow`, `TableCell`, `Paragraph`, `TextRun`, `ExternalHyperlink`.
- Label column: 22% width. Value column: 78%.
- Returns `Buffer` from `Packer.toBuffer(doc)`.

**PDF specifics:**
- Landscape A4, `pdfkit` with `bufferPages: true` for page number footer.
- Manual row-height calculation using `doc.heightOfString()` to fit text.
- `ensurePdfSpace()` adds a new page when content overflows.
- Footer: "Generated by MOM AI | Page X of Y" on every page.
- Returns `Buffer.concat(chunks)` from stream.

**`normaliseMom()`** — called by both exporters to handle field name variations:
```js
// mom.metadata OR mom.meeting_metadata (both are supported)
// meta.date_time OR meta.datetime OR meta.date
// meta.mode OR meta.location OR meta.venue
// meta.meeting_recording OR meta.recording_url OR meta.recording
// action.group OR action.team OR action.organization OR action.company OR action.owner
```

**`actionGroups(actions)`** — groups action items by `action.group` field. Each group gets its own "Action items for \<group\>" section. This is why `group` field in MOM JSON matters.

**API route:** `POST /api/export/:format` (format = `docx` | `pdf`)
- Body: `{ session_id, mom }`
- Response: binary buffer with `Content-Type` and `Content-Disposition` headers.

---

## Transcript Quality Analysis (`backend/agents/transcript-analysis.js`)

**Purpose:** Analyze raw transcript before repair/generation. Returns quality score + targeted clarification questions if needed.

**`analyzeTranscriptQuality(rawTranscript, context)`** returns:
```js
{
  status: 'ready' | 'needs_clarification',
  quality_score: 0-100,
  metrics: { word_count, placeholder_count, placeholder_ratio, timestamp_count, speaker_count, unique_word_ratio },
  speakers: string[],
  discussion_points: string[],
  issues: [{ code, severity: 'blocking' | 'warning', message }],
  clarification_questions: [{ id, question, reason, required: boolean }]
}
```

**Blocking issues (prevent generation):**
- `too_short` — fewer than 30 words
- `many_unclear_segments` — 6+ `[inaudible]` / `???` markers or >8% ratio
- `incomplete_flow` — contains "recording stopped", "audio lost", trailing `...`
- `unclear_decision_or_action` — `[inaudible]` on a line that also has action/decision keywords

**Warning issues:**
- `missing_speaker_labels` — no `Name:` patterns found
- `missing_attendees` — context has no attendees
- `ambiguous_action_items` — action keywords but no clear owner pattern
- `thin_discussion_points` — unique word ratio < 28%

**`formatClarificationAnswers(answers)`** — converts `[{ question, answer }]` array to a formatted string for injection into repair/MOM agent prompts. Used by both repair-agent and mom-agent.

---

## Live Mode — WebSocket Proxy (`backend/websocket/live-proxy.js`)

**URL:** `ws://localhost:3001/ws/voice`
**Gemini Live model:** `models/gemini-3.1-flash-live-preview`

**4-phase state machine per connection:**

### Phase 1 — Context Gathering (voice)
- On connect, backend opens a `NodeWS` to Gemini Live with `LIVE_CONTEXT_SYSTEM_PROMPT`.
- Sends setup message with `responseModalities: ['AUDIO']`.
- After `setupComplete`, sends a greeting to kick off the 5-question context flow.
- Model audio responses → client receives `{ type: 'agent_response', text }`.
- User audio → client sends `{ type: 'audio_chunk', data: base64PCM }` → forwarded to Gemini.
- When model emits `CONTEXT_COMPLETE:{...}` marker in text → phase transitions to 2, client receives `{ type: 'context_complete', context }`.
- Progress tracking: `{ type: 'question_progress', current, total: 5 }`.

### Phase 2 — Live Transcription
- User audio continues flowing to Gemini.
- `content.inputTranscription.text` chunks are accumulated in `transcriptBuffer`.
- Speaker alternates heuristically between `[Speaker 1]` and `[Speaker 2]`.
- Client receives `{ type: 'transcript_chunk', text, speaker }`.
- No agent responses sent to client in this phase.

### Phase 3 — Clarification (after meeting ends)
- User sends `{ type: 'end_meeting' }`.
- Model is prompted to ask up to 5 targeted clarification questions.
- Client receives `{ type: 'clarification_question', text }`.
- User answers via voice → continue loop.
- When model emits `CLARIFICATION_COMPLETE:{...}` → phase 4 starts, `processMOM()` called.

### Phase 4 — MOM Processing
- Gemini Live WS closed.
- `repairTranscript(fullTranscript, fullContext)` → `generateMOM(repaired, fullContext)`.
- Client receives `{ type: 'processing', message }` during processing.
- Client receives `{ type: 'mom_ready', mom }` when done.

**Audio format:** PCM 16kHz mono, base64-encoded.
```js
// Client → backend:
{ type: 'audio_chunk', data: '<base64 PCM>' }
// Backend → Gemini:
{ realtimeInput: { mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: '<base64>' }] } }
```

**Reconnect logic:** Up to 3 attempts with backoffs [500ms, 1000ms, 2000ms] if Gemini WS drops unexpectedly before phase 4.

---

## Frontend — Session Page Flow (`frontend/app/session/page.tsx`)

**4 stages, controlled by `stage` state (1–4):**

### Stage 1 — Input
Three input modes:
- `paste` → textarea, "Continue →" button → stage 2
- `upload` → file input (.txt, .docx, .vtt, .srt) → parsed client-side → stage 2
  - `.vtt`/`.srt`: strips timestamps, WEBVTT header, index numbers
  - `.docx`: uses `mammoth` library (`mammoth.extractRawText()`)
- `record` → sets contextMode to 'voice', jumps to stage 2

### Stage 2 — Context
- `chat` mode: `<ChatAgent>` component — text chat with context agent
- `voice` mode: `<VoiceAgent>` component — WebSocket to `/ws/voice`
- When `onContextComplete(ctx)` fires, shows `<ContextSummary>` with "Looks good, proceed →" button.
- "Proceed" calls `runProcessing()`.

### Stage 3 — Processing
Sequential fetch pipeline with AbortController for cancel:
1. `POST /api/transcript/repair` → shows diff panel on completion
2. `POST /api/mom/generate` → stores MOM
3. 600ms delay, then stage 4

Shows `<ProcessRow>` status indicators (idle / running spinner / done / error).
Shows `<DiffPanel>` side-by-side word diff after repair completes.

### Stage 4 — MOM Ready
- Renders `<MOMViewer mom={mom} sessionId={sessionId} />`

**Live Mode:** Replaces stages 1–3. `<VoiceAgent>` or `<AudioUpload>` handles full pipeline via WebSocket. On `mom_ready` → `setMom(m); setStage(4)`.

---

## Frontend — MOMViewer Component (`frontend/app/session/components/MOMViewer.tsx`)

Renders all MOM fields. Key behaviors:

**Field normalisation** (handles both `mom.metadata` and `mom.meeting_metadata`):
```ts
const meta        = (mom as any).metadata ?? mom.meeting_metadata ?? {};
const attendees   = meta.attendees ?? [];
const discussions = mom.key_discussions ?? [];
const decisions   = mom.decisions ?? [];
const actions     = mom.action_items ?? [];
const risks       = (mom as any).risks_and_concerns ?? [];
const agenda      = mom.agenda_items ?? [];
const lowConfidence = mom.low_confidence_items ?? [];
const questions     = mom.clarification_questions ?? [];
```

**Copy to clipboard:** `momToText(mom)` serializes all fields to plain text, copied via `navigator.clipboard.writeText()`.

**Export:** `POST /api/export/docx` or `POST /api/export/pdf` with `{ session_id, mom }`. Response is binary blob → creates `<a>` element and triggers download. Extracts filename from `Content-Disposition` header.

**Sections rendered:**
1. Header card — title, type, date, duration, facilitator, attendee chips
2. Executive Summary
3. Agenda Items (collapsible, only if non-empty)
4. Key Discussions (collapsible, border-left violet, topic + summary + outcome)
5. Decisions Made (collapsible, green checkmarks)
6. Action Items table — task / owner / due date / priority badge
7. Risks & Concerns (collapsible, defaultOpen=false)
8. Clarification Needed (collapsible, blue cards)
9. Needs Review / Low Confidence Items (collapsible, amber cards)
10. Next Steps + Next Meeting date

---

## Frontend API Routes (Next.js Thin Proxies)

All routes in `frontend/app/api/` just forward to the backend. Pattern:

```ts
// POST /api/transcript/repair → http://localhost:3001/api/transcript/repair
// POST /api/mom/generate     → http://localhost:3001/api/generate (NOTE: route difference)
// POST /api/export/docx      → http://localhost:3001/api/export/docx
// POST /api/export/pdf       → http://localhost:3001/api/export/pdf
```

Export route is dynamic: `app/api/export/[format]/route.ts` handles both `docx` and `pdf` via `params.format`. Returns binary buffer with original `Content-Type` and `Content-Disposition` headers passed through.

---

## Backend Session Store (`backend/routes/session.js`)

In-memory `Map` keyed by UUID (`crypto.randomUUID()`). No persistence. Shape:
```js
{
  session_id: uuid,
  mode: 'chat' | 'voice',
  context: null,
  rawTranscript: null,
  repairedTranscript: null,
  mom: null,
  createdAt: Date,
  updatedAt: Date,
}
```

Routes store transcript and MOM into session on successful processing.

---

## Rate Limiting

`express-rate-limit` with two tiers:
- General API: 10 req/min per IP (`apiLimiter` — applied globally)
- AI routes: 3 req/min per IP (`aiLimiter` — applied to `/api/context`, `/api/transcript`, `/api/mom`)

---

## Key Implementation Gotchas

1. **JSON extraction** — Always strip markdown fences before `JSON.parse`. Gemini sometimes wraps JSON in ```json blocks even when `responseMimeType: 'application/json'` is set.

2. **Marker parsing** — `CONTEXT_COMPLETE:` and `CLARIFICATION_COMPLETE:` are inline markers the model emits at end of its text. Parse by finding the marker index, slicing from there, and reading until newline or end-of-string.

3. **History format differences** — Gemini uses `role: 'model'`, OpenAI/Groq uses `role: 'assistant'`. The llm-client normalises on both sides.

4. **MOM field aliases** — The export agent and MOMViewer both handle both `mom.metadata` and `mom.meeting_metadata`. Normalize early (`normaliseMom()` pattern).

5. **Action item `group` field** — Critical for export grouping. MOM system prompt explicitly instructs: use team/company/department when clear, fall back to owner name. Export sections are "Action items for \<group\>".

6. **Binary export proxying** — Next.js proxy route must use `res.arrayBuffer()` (not `res.json()`) and return `new NextResponse(buffer, { headers: {...} })` to preserve binary content and Content-Disposition.

7. **Gemini Live responseModalities** — Must be `['AUDIO']` for voice responses. Text transcription of user input comes via `content.inputTranscription.text`, model text via `content.modelTurn.parts[].text`.

8. **Audio format** — Gemini Live expects base64-encoded raw PCM at 16000Hz mono. Frontend captures via Web Audio API, downsamples to 16kHz, converts Float32 → Int16 PCM → base64.

9. **Speaker toggling** — The live proxy heuristically alternates `[Speaker 1]` / `[Speaker 2]` on each user transcription turn. Real speaker diarization is not implemented.

10. **Sanitize before AI** — Strip control characters (`\x00-\x08\x0B\x0C\x0E-\x1F\x7F`), limit to 50,000 chars. Do this before any AI call, not just before display.

---

## Reproduction Checklist

- [ ] Backend: Express + CORS (allow `localhost:3000`) + express-json (10mb limit)
- [ ] Backend: `ws` WebSocket server on same HTTP server, path `/ws/voice`
- [ ] Backend: Rate limiter middleware (general + AI tiers)
- [ ] Backend: `llm-client.js` with provider switching (Gemini / Groq)
- [ ] Backend: All 4 agents (context, repair, mom, export)
- [ ] Backend: `transcript-analysis.js` for quality scoring
- [ ] Backend: `live-proxy.js` 4-phase state machine
- [ ] Backend: All routes wired in `index.js`
- [ ] Frontend: Next.js 14 App Router
- [ ] Frontend: Thin proxy routes for all backend endpoints
- [ ] Frontend: 4-stage session page with AbortController cancel
- [ ] Frontend: MOMViewer with copy + binary export download
- [ ] Frontend: File upload with mammoth + VTT/SRT parser
- [ ] Frontend: ChatAgent (text) + VoiceAgent (WS) for context intake
- [ ] Env: Both `GEMINI_API_KEY` and `LLM_MODEL` set
