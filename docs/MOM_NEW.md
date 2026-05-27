# MOM Generation — Build Guide

## What to Build
AI pipeline: raw transcript → repaired transcript → structured MOM JSON → DOCX/PDF export.
UI: dark-themed, violet accent, 4-stage wizard.

---

## Pipeline (3 steps, sequential)

```
raw transcript + context
        │
        ▼
  [Repair Agent]  ← fix [inaudible], speaker labels, filler words
        │
        ▼
  [MOM Agent]     ← generate structured JSON via LLM
        │
        ▼
  [Export Agent]  ← convert JSON → .docx / .pdf
```

---

## Step 1 — Context Collection

Before repair/generate, collect meeting context via chat (5 questions, one at a time):

```
1. Meeting type? (sprint, board, client, HR, general)
2. Main topic/project?
3. Attendees? (names + roles)
4. Domain terms/acronyms?
5. Language? (English, Hindi, Hinglish, Mixed)
```

LLM emits `CONTEXT_COMPLETE:{...json...}` when done. Parse marker, strip from display.

**Context JSON:**
```json
{
  "meeting_type": "sprint",
  "topic": "Q2 planning",
  "attendees": [{ "name": "Priya", "role": "PM" }],
  "domain_terms": ["CRM", "lead score"],
  "domain": "Product",
  "language": "English"
}
```

---

## Step 2 — Repair Agent

**System prompt rules:**
- Fix `[inaudible]`/`???` using surrounding context
- Fix mis-transcribed names using attendees list
- Add speaker labels (`Priya: ...`)
- Remove filler words (um, uh, like)
- Mark uncertain fixes as `[?word?]`
- Never add information not in transcript
- Preserve Hindi/regional language as-is
- Return ONLY repaired transcript, no preamble

**LLM call:**
```
systemInstruction: REPAIR_SYSTEM_PROMPT
userMessage: "Meeting context:\n{context}\n\nRaw transcript:\n---\n{transcript}\n---"
```

---

## Step 3 — MOM Agent

**LLM call:**
```
systemInstruction: MOM_SYSTEM_PROMPT
userMessage: "Meeting context:\n{context}\n\nTranscript:\n---\n{transcript}\n---\nGenerate the MOM JSON now."
responseMimeType: "application/json"
```

**Output JSON schema:**
```json
{
  "metadata": {
    "title": "string",
    "meeting_type": "string",
    "date": "string|null",
    "date_time": "string|null",
    "mode": "in-person|online|hybrid|null",
    "meeting_recording": "URL|null",
    "duration": "string|null",
    "facilitator": "string|null",
    "attendees": [{ "name": "string", "role": "string" }]
  },
  "executive_summary": "2-3 sentences",
  "agenda_items": ["string"],
  "key_discussions": [{ "topic": "string", "summary": "string", "outcome": "string" }],
  "decisions": [{ "decision": "string", "decided_by": "string|null", "rationale": "string|null" }],
  "action_items": [{
    "task": "string", "owner": "string",
    "group": "team/dept/company — used for export grouping",
    "due_date": "string|null", "priority": "high|medium|low"
  }],
  "risks_and_concerns": ["string"],
  "next_steps": "string",
  "next_meeting": "string|null",
  "low_confidence_items": [{ "item": "string", "reason": "string" }],
  "clarification_questions": [{ "question": "string", "context": "string" }]
}
```

**Critical accuracy rules:**
- Only mark decision if transcript has: "yes", "agreed", "confirmed", "we will", "it's decided"
- Never invent owners, due dates, attendee names, budgets
- `agenda_items`: only if explicit agenda stated, else `[]`
- `action_items.group`: used by export to create "Action items for \<group\>" sections
- Strip markdown fences before `JSON.parse` — LLM may wrap in ```json

---

## Step 4 — Export Agent

**Document layout (both DOCX + PDF, landscape A4, 2-column table):**

```
┌─────────────────────────────────────────────┐
│ MEETING DETAILS          [blue header]       │
│ Meeting Title      │ <value>                 │
│ Date & Time        │ <value>                 │
│ Mode               │ <value>                 │
│ Meeting Recording  │ <hyperlink>             │
│ Attendees          │ Name (Role), ...        │
│ Agenda             │ item1, item2, ...       │
├─────────────────────────────────────────────┤
│ POINTS DISCUSSED         [blue header]       │
│ <topic>            │ <summary>\nOutcome: ... │
│ Decisions          │ decision (By: who) ...  │
│ Next Steps         │ <next_steps>            │
├─────────────────────────────────────────────┤
│ ACTION ITEMS FOR <Group1>  [blue header]     │
│ 1                  │ Task\nOwner\nDue\nPrio  │
│ 2                  │ ...                     │
├─────────────────────────────────────────────┤
│ ACTION ITEMS FOR <Group2>  [blue header]     │
│ ...                                         │
└─────────────────────────────────────────────┘
```

Label col: 22% width. Value col: 78%. Blue header: `#0B5D99` white bold text.

**Packages:** `docx` npm for Word, `pdfkit` for PDF. PDF needs `bufferPages: true` for page footer.

**Action grouping:** `action.group` field → one section per unique group value.

---

## UI — 4-Stage Wizard

**Stack:** Next.js 14 App Router, TypeScript, Tailwind CSS. Dark theme (`bg-gray-950`), violet accent (`violet-600`).

### Stage 1 — Input
Three modes (card selector):
- Paste transcript → textarea → "Continue →"
- Upload file → `.txt` `.docx` `.vtt` `.srt` (mammoth for docx, strip timestamps for vtt/srt)
- Record (beta)

### Stage 2 — Context
Chat interface with context agent. Show context summary card when done:
```
✓ Context collected
Meeting type: [sprint]   Domain: [Product]
Topic: Q2 planning
Attendees: [Priya · PM] [Ravi · Dev]
[Looks good, proceed →]
```

### Stage 3 — Processing
Sequential status rows:
```
● Repairing transcript with domain context…   [spinner → ✓]
● Generating structured Minutes of Meeting…   [idle → spinner → ✓]
● Preparing export formats…                   [idle → ✓]
```
After repair: show side-by-side word diff panel (red = removed, green = added).
Cancel button with AbortController.

### Stage 4 — MOM Ready
`<MOMViewer>` component with collapsible sections:
- Header card: title, type, date, duration, facilitator + attendee chips
- Executive Summary
- Agenda Items (if non-empty)
- Key Discussions (border-left violet)
- Decisions Made (green ✓)
- Action Items (table: task / owner / due / priority badge)
- Risks & Concerns (collapsed by default)
- Clarification Needed (blue cards)
- Needs Review — Low Confidence (amber cards)
- Next Steps + next meeting date

Export buttons in header:
```
[📋 Copy Text]  [↓ Download Word]  [↓ Download PDF]
```
Download: POST `/api/export/docx` or `/api/export/pdf` with `{ session_id, mom }` → binary blob → `<a download>` trigger.

---

## API Contracts

| Route | Method | Body | Response |
|---|---|---|---|
| `POST /api/session` | POST | `{ mode }` | `{ session_id }` |
| `POST /api/context/chat` | POST | `{ session_id, message, history }` | `{ done, message, context, history }` |
| `POST /api/transcript/repair` | POST | `{ session_id, raw_transcript, context }` | `{ repaired_transcript, changes_count }` |
| `POST /api/mom/generate` | POST | `{ session_id, transcript, context }` | `{ mom }` |
| `POST /api/export/:format` | POST | `{ session_id, mom }` | binary buffer |

---

## Gotchas

1. JSON fences — always strip ```json before parse
2. `CONTEXT_COMPLETE:` marker — parse from that index to `\n` or EOL
3. Both `mom.metadata` and `mom.meeting_metadata` may exist — normalize with `??`
4. Export: use `res.arrayBuffer()` in Next.js proxy, return `new NextResponse(buffer, { headers })`
5. Transcript validation: min 50 chars before sending to AI, max 50k chars

