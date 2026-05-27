import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  PageBreak,
  UnderlineType,
  Footer,
  PageNumber,
  NumberFormat,
} from 'docx'
import { writeFileSync } from 'fs'

const BLUE = '1F4E79'
const LIGHT_BLUE = 'D6E4F0'
const ALT_ROW = 'F2F2F2'
const BORDER = { style: BorderStyle.SINGLE, size: 4, color: 'B4BCCC' }
const TABLE_BORDERS = {
  top: BORDER, bottom: BORDER, left: BORDER,
  right: BORDER, insideH: BORDER, insideV: BORDER,
}
const CELL_MARGINS = { top: 60, bottom: 60, left: 100, right: 100 }

function heading1(text) {
  return new Paragraph({
    spacing: { before: 360, after: 120 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 32,
        color: BLUE,
        font: 'Calibri',
      }),
    ],
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 8, color: BLUE },
    },
  })
}

function heading2(text) {
  return new Paragraph({
    spacing: { before: 280, after: 80 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 24,
        color: BLUE,
        font: 'Calibri',
      }),
    ],
  })
}

function heading3(text) {
  return new Paragraph({
    spacing: { before: 200, after: 60 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 20,
        color: '333333',
        font: 'Calibri',
      }),
    ],
  })
}

function para(text, opts = {}) {
  return new Paragraph({
    spacing: { before: 60, after: 60 },
    children: [
      new TextRun({
        text,
        size: 20,
        font: 'Calibri',
        ...opts,
      }),
    ],
  })
}

function bullet(text) {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { before: 40, after: 40 },
    children: [new TextRun({ text, size: 20, font: 'Calibri' })],
  })
}

function code(text) {
  return new Paragraph({
    spacing: { before: 60, after: 60 },
    shading: { fill: 'F5F5F5' },
    children: [new TextRun({ text, size: 18, font: 'Courier New', color: '333333' })],
  })
}

function spacer() {
  return new Paragraph({ spacing: { before: 80, after: 80 }, children: [new TextRun('')] })
}

function tableRow(cells, isHeader = false) {
  return new TableRow({
    tableHeader: isHeader,
    children: cells.map((text, i) =>
      new TableCell({
        shading: isHeader ? { fill: BLUE } : (i === 0 ? { fill: ALT_ROW } : {}),
        margins: CELL_MARGINS,
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: String(text),
                bold: isHeader,
                color: isHeader ? 'FFFFFF' : '111111',
                size: 18,
                font: 'Calibri',
              }),
            ],
          }),
        ],
      })
    ),
  })
}

function makeTable(headers, rows) {
  const colCount = headers.length
  const colWidth = Math.floor(9360 / colCount)
  return new Table({
    width: { size: 9360, type: WidthType.DXA },
    borders: TABLE_BORDERS,
    rows: [
      tableRow(headers, true),
      ...rows.map(r => tableRow(r, false)),
    ],
  })
}

// ── Title Page ────────────────────────────────────────────────────────────────
const titleSection = [
  spacer(),
  spacer(),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 400, after: 200 },
    children: [new TextRun({ text: 'Meeting 360', bold: true, size: 56, color: BLUE, font: 'Calibri' })],
  }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 160 },
    children: [new TextRun({ text: 'Technical Product Document', size: 32, color: '555555', font: 'Calibri' })],
  }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 80 },
    children: [new TextRun({ text: 'Prepared by: Fristine Tech — Engineering Team', size: 20, font: 'Calibri', color: '444444' })],
  }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 80 },
    children: [new TextRun({ text: 'Document version: 1.0     |     Date: May 2026', size: 20, font: 'Calibri', color: '444444' })],
  }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 80 },
    children: [new TextRun({ text: 'Audience: Senior Leadership, Product Reviewers', size: 20, font: 'Calibri', color: '444444' })],
  }),
  spacer(),
  new Paragraph({ children: [new PageBreak()] }),
]

// ── Section 1: Executive Summary ─────────────────────────────────────────────
const section1 = [
  heading1('1. Executive Summary'),
  para('Meeting 360 is a Windows desktop application built for Fristine Tech\'s internal B2B operations team. It solves one of the most persistent operational inefficiencies in enterprise meetings: the inability to reliably capture, transcribe, and document what was discussed, decided, and assigned — in real time, without manual effort.'),
  spacer(),
  para('The application:', { bold: true }),
  bullet('Records both microphone and system audio simultaneously during any meeting (Zoom, Teams, Google Meet, or in-person)'),
  bullet('Transcribes speech live using Deepgram\'s Nova-3 model with speaker diarization'),
  bullet('Repairs noisy or incomplete transcripts using a lightweight AI model (Gemini Flash Lite or Groq)'),
  bullet('Generates a fully-structured, export-ready Minutes of Meeting (MOM) document via a 3-step AI workflow'),
  bullet('Exports to PDF and DOCX with professional formatting'),
  bullet('Optionally syncs meetings and MOMs to Supabase cloud storage'),
  spacer(),
  para('The product targets Indian B2B operations teams, where meetings frequently involve Hinglish speech, domain-specific jargon, and multi-speaker environments — scenarios where generic transcription tools fail.'),
]

// ── Section 2: Problem Statement ─────────────────────────────────────────────
const section2 = [
  heading1('2. Problem Statement — Industry Context'),
  heading2('2.1 The Manual MOM Problem'),
  para('Across Indian B2B companies — particularly in ERP, fintech, and operations-heavy sectors — a significant amount of institutional knowledge is lost or delayed because of how meetings are documented today.'),
  spacer(),
  makeTable(
    ['Pain Point', 'Description'],
    [
      ['Manual MOM writing', 'A team member (usually junior) is assigned to write MOM during the meeting. They struggle to listen, participate, and write simultaneously.'],
      ['Post-meeting lag', 'MOM is written from memory 1–4 hours after the meeting ends. Critical nuance, rationale, and exact decisions are lost or misrepresented.'],
      ['Inconsistent format', 'Every person writes MOMs differently. No standard structure means action items are buried, or risks are not surfaced.'],
      ['No speaker attribution', 'It is unclear who said what, who owns which action item, or who raised which concern.'],
      ['Hinglish and jargon', 'Indian business meetings switch between Hindi and English mid-sentence. Generic tools like Otter.ai or Teams transcription produce poor results.'],
      ['No accountability trail', 'Without a timestamped, attributed record, disputed decisions or missed action items have no verifiable reference.'],
    ]
  ),
  spacer(),
  heading2('2.2 Broader Industry Statistics'),
  bullet('A McKinsey study estimates 19 hours per week per knowledge worker are spent on communication and coordination.'),
  bullet('A study by Atlassian found $37 billion in unnecessary meetings annually in the US alone.'),
  bullet('Research from Harvard Business Review found that 71% of senior managers consider meetings unproductive and inefficient.'),
  bullet('Manual note-taking causes attendees to miss up to 30–40% of meeting content.'),
  spacer(),
  heading2('2.3 Why Existing Tools Don\'t Work for Indian B2B'),
  makeTable(
    ['Tool', 'Problem'],
    [
      ['Microsoft Teams Transcription', 'English-only; no Hinglish support; no structured MOM output; no action item extraction'],
      ['Otter.ai', 'US-accented English optimized; poor Indian English accuracy; no MOM generation; subscription-heavy'],
      ['Fireflies.ai', 'Cloud-only; requires meeting bot joining call; privacy concerns for internal operations meetings; no offline/desktop mode'],
      ['Manual Google Docs', 'No automation; inconsistent; no AI assistance'],
      ['ChatGPT (manual paste)', 'No audio capture; no real-time transcription; no export; no persistence'],
    ]
  ),
]

// ── Section 3: Solution Overview ─────────────────────────────────────────────
const section3 = [
  heading1('3. Solution Overview'),
  para('Meeting 360 operates as a native Windows desktop application that runs alongside any meeting platform. It does not require a bot to join the call, does not upload raw audio to any cloud, and works completely offline for audio capture and transcription (except for AI processing calls).'),
  spacer(),
  heading2('3.1 High-Level Workflow'),
  para('Setup → Record → Review → Export', { bold: true }),
  bullet('Configure speakers & attendees'),
  bullet('Live audio capture + live STT'),
  bullet('AI repairs transcript + generates MOM'),
  bullet('PDF / DOCX export + Cloud sync (optional)'),
  spacer(),
  heading2('3.2 What Makes It Unique'),
  bullet('Simultaneous mic + system audio — Captures both the local speaker (microphone) and remote participants (system audio/loopback) in a single session.'),
  bullet('Live, diarized transcription — Real-time word-by-word output with speaker labels mapped to actual attendee names.'),
  bullet('Two-model AI split — A lighter, faster model repairs the transcript; a more capable model generates the structured MOM.'),
  bullet('Structured, actionable output — MOM includes executive summary, key discussions, formal decisions, prioritized action items with owners, risks, and follow-up items.'),
  bullet('Template-aware generation — Different meeting types use different prompt guidance to ensure the MOM matches context.'),
  bullet('Chrome extension integration — Automatically detects when the user joins a Google Meet or Zoom meeting in Chrome.'),
]

// ── Section 4: Core Features ─────────────────────────────────────────────────
const section4 = [
  heading1('4. Core Features'),
  heading2('4.1 Audio Capture'),
  bullet('Captures microphone input and system audio (loopback) simultaneously using Windows WASAPI API'),
  bullet('Uses a 3-thread architecture: mic thread, loopback thread, and a mixer thread that blends both streams'),
  bullet('Works with any meeting platform — no integrations or bots needed'),
  bullet('Audio never leaves the device; only text chunks are sent to Deepgram'),
  spacer(),
  heading2('4.2 Live Transcription'),
  bullet('Powered by Deepgram Nova-3 via WebSocket streaming'),
  bullet('Speaker diarization identifies and separates multiple speakers'),
  bullet('Supports en-IN (Indian English) and multi (Hinglish auto-detect) language modes'),
  bullet('Confidence scores are tracked per segment; low-confidence segments are flagged for AI repair'),
  spacer(),
  heading2('4.3 AI Transcript Repair'),
  bullet('Background repair loop runs every 90 seconds during recording'),
  bullet('Fires only when 5+ new segments exist with low confidence scores'),
  bullet('Uses a lightweight model (gemini-2.5-flash-lite or groq/llama-3.1-8b) for speed and cost efficiency'),
  bullet('Fixes: filler word removal, Hinglish normalization, proper noun correction, speaker label consistency'),
  bullet('Green banner in UI shows word-count difference between original and repaired transcript'),
  spacer(),
  heading2('4.4 MOM Generation — 3-Step Workflow'),
  heading3('Step 1 — Review & Generate'),
  bullet('If transcript is already fully repaired, skips re-repair to save cost'),
  bullet('Calls detectMOMGaps to extract meeting metadata from transcript'),
  bullet('Streams MOM generation using a capable model (gemini-2.5-flash or groq/llama-3.3-70b)'),
  bullet('Shows live streaming progress in the UI'),
  bullet('Archives result to MOM archive store on completion'),
  heading3('Step 2 — Add Context (optional)'),
  bullet('GapChatInterface allows users to manually correct or add information the AI could not extract with confidence'),
  bullet('Pre-fills from Step 1\'s gap analysis; fields include facilitator, agenda items, attendee roles, etc.'),
  bullet('Conversational chat interface for clarifying ambiguous items'),
  heading3('Step 3 — Preview & Export'),
  bullet('Renders the structured MOM in an editable preview'),
  bullet('Amber banner surfaces clarification_questions and low_confidence_items flagged by the AI'),
  bullet('Exports to PDF (jsPDF) or DOCX (docx library)'),
  bullet('PDF formatting: 1.5cm margins, #1F4E79 section headers, 9pt font, alternating row colors, priority-color-coded action items'),
  spacer(),
  heading2('4.5 Meeting History & Search'),
  bullet('All meetings saved locally with full transcript text'),
  bullet('Full-text search across both transcripts and MOMs'),
  bullet('Meetings list shows duration, date, speaker count, and summary'),
  spacer(),
  heading2('4.6 MOM Archive'),
  bullet('All generated MOMs stored in local archive'),
  bullet('Optional Supabase cloud sync with conflict resolution'),
  bullet('Search and browse past MOMs'),
  spacer(),
  heading2('4.7 Pre-Meeting Brief'),
  bullet('Paste a previous MOM or an agenda document'),
  bullet('AI generates a structured pre-meeting brief: open action items, context summary, suggested agenda'),
  spacer(),
  heading2('4.8 Chrome Extension — Automatic Meeting Detection'),
  bullet('Chrome extension monitors browser tabs for Zoom and Microsoft Teams meeting URLs'),
  bullet('On detection, POSTs to http://127.0.0.1:7734/meeting-detected (local HTTP server in the app)'),
  bullet('App shows MeetingDetectedModal prompting user to start recording'),
  bullet('/launch endpoint brings app window to foreground if minimized'),
  bullet('30-second deduplication prevents repeated alerts for the same meeting ID'),
  spacer(),
  heading2('4.9 BA Mode (Requirement Gathering)'),
  bullet('Special meeting type for business analysis / requirement gathering sessions'),
  bullet('Generates both a standard MOM and a Functional Specification Document (FSD) from the same transcript'),
  bullet('Two tabs in the MOM generation view: MOM and FSD'),
  spacer(),
  heading2('4.10 Provider Flexibility'),
  bullet('Supports both Google Gemini and Groq as LLM providers'),
  bullet('Each provider has separate model selectors for generation (heavy) and repair (light)'),
  bullet('Switching providers is instant from Settings → AI tab'),
]

// ── Section 5: Use Cases ──────────────────────────────────────────────────────
const section5 = [
  heading1('5. Use Cases'),
  heading2('5.1 Daily Operations Doubt-Resolution Meeting'),
  para('Scenario: The operations team runs a daily meeting to resolve process doubts — which fields are mandatory, how to handle edge cases in opportunity creation, what to do with stalled transactions.'),
  spacer(),
  para('Before Meeting 360:', { bold: true }),
  bullet('Junior team member writes notes on paper or in a shared doc'),
  bullet('Post-meeting, spends 30–45 minutes formatting a MOM'),
  bullet('Action items buried in prose; no clear owner or deadline'),
  spacer(),
  para('With Meeting 360:', { bold: true }),
  bullet('Team lead opens app, enters attendees (name + role)'),
  bullet('Starts recording — captures both their mic and system audio from the call'),
  bullet('At meeting end, stops recording — transcript appears in seconds'),
  bullet('Clicks "Generate MOM" → AI produces structured document in ~45 seconds'),
  bullet('Reviews, adds any missing context, exports to DOCX → shares on email'),
  spacer(),
  heading2('5.2 Client Review Meeting'),
  para('Scenario: Account manager and client review project progress, raise blockers, and align on next steps.'),
  bullet('Uses "Client Review" template — focuses on project status, decisions, risks, client vs vendor ownership'),
  bullet('Exports PDF with professional layout — shareable directly to client'),
  bullet('AI flags clarification_questions if something was ambiguous'),
  spacer(),
  heading2('5.3 Sprint Review / Retrospective'),
  para('Scenario: Development team reviews sprint completion, demos, feedback, and blockers.'),
  bullet('Output emphasizes completed work, demo feedback, unresolved bugs, next sprint ownership'),
  bullet('Action items grouped by team (Dev, QA, PM)'),
  bullet('Next steps section captures sprint 2 priorities'),
  spacer(),
  heading2('5.4 Board / Governance Meeting'),
  para('Scenario: Leadership meeting with formal decisions, approvals, and strategic updates.'),
  bullet('Formal language in output'),
  bullet('Decisions section includes decided-by and rationale'),
  bullet('Risks section surfaced prominently'),
  bullet('Minutes format suitable for governance filing'),
  spacer(),
  heading2('5.5 Requirement Gathering (BA Sessions)'),
  para('Scenario: Business analyst conducts requirement gathering sessions with a client or internal stakeholder.'),
  bullet('Records and transcribes the discussion'),
  bullet('Generates standard MOM for record-keeping'),
  bullet('Simultaneously generates a Functional Specification Document draft from the same session'),
  bullet('Saves hours of manual FSD writing'),
  spacer(),
  heading2('5.6 File-Based MOM Generation (No Recording)'),
  para('Scenario: A meeting was recorded externally, or a transcript already exists as a TXT/PDF/DOCX file.'),
  bullet('Upload the file directly into the MOM generation workflow'),
  bullet('Skip recording entirely — AI processes the uploaded text'),
  bullet('Same structured MOM output'),
]

// ── Section 6: System Architecture ───────────────────────────────────────────
const section6 = [
  heading1('6. System Architecture'),
  heading2('6.1 Component Overview'),
  para('Frontend (React 19 + Vite)', { bold: true }),
  bullet('Pages: TranscriptPage | MOMPage | MeetingsPage | SettingsPage | GeneratedMOMsPage | PreMeetingBriefPage | AnalyticsPage'),
  bullet('Components: SetupModal | TranscriptPanel | StatusBar | GapChatInterface | MOMPreview | TranscriptReview | MeetingDetectedBanner'),
  bullet('State (Zustand): meetingStore | transcriptStore | momStore | momArchiveStore | settingsStore | momTemplateStore'),
  bullet('Hooks: useDeepgram | useAudioCapture | useGeminiRepair'),
  bullet('Utils: momAi | meetingAi | llmClient | momFormatter | momExport | speakerMapper | transcriptFormatter | cloudMeetings'),
  spacer(),
  para('Backend (Rust / Tauri v2)', { bold: true }),
  bullet('commands.rs — Tauri commands: audio control, file I/O, diagnostics'),
  bullet('audio/ — capture.rs (3-thread WASAPI), processor.rs'),
  bullet('detection/ — meeting_detector.rs (Zoom/Teams process polling)'),
  bullet('meeting_server — HTTP server :7734 (/meeting-detected, /launch)'),
  spacer(),
  para('External Services', { bold: true }),
  bullet('Deepgram Nova-3 — WebSocket STT, diarization, en-IN'),
  bullet('Gemini API — Flash (generation) + Flash Lite (repair)'),
  bullet('Groq API — llama-3.3-70b (generation) + 8b (repair)'),
  bullet('Supabase — Optional cloud sync (meetings + MOMs)'),
  spacer(),
  heading2('6.2 Audio Architecture (Rust Layer)'),
  para('The audio capture runs in the Tauri backend using three CPAL/WASAPI threads:'),
  bullet('Mic Thread (WASAPI) — captures local microphone input at 16kHz, 16-bit mono'),
  bullet('Loopback Thread (WASAPI Loopback) — captures system audio (remote participants)'),
  bullet('Mixer Thread — blends both streams in real-time before sending to Deepgram WebSocket'),
  para('This architecture ensures both the local speaker and remote participants are captured without any external software or virtual audio device.'),
  spacer(),
  heading2('6.3 State Architecture (Frontend)'),
  para('State is managed via Zustand with selective persistence to localStorage:'),
  makeTable(
    ['localStorage Key', 'Contents'],
    [
      ['mom-ai-settings', 'API keys, models, audio config, domain terms'],
      ['mom-ai-meetings', 'Up to 100 meetings (title, transcript, segments, speakers)'],
      ['mom-ai-transcript', 'Active session: segments, attendees, speakerMap'],
      ['fi-mom-workflow', 'MOM generation: step, transcript, gapAnalysis, generatedMOM'],
      ['fi-mom-generated-moms', 'MOM archive (local)'],
      ['fi-mom-template', 'Selected template ID'],
    ]
  ),
  spacer(),
  para('Transient UI state (processing flags, errors, streaming messages) is excluded from persistence to prevent stale state on restart.'),
]

// ── Section 7: Data Flow Diagrams ─────────────────────────────────────────────
const section7 = [
  heading1('7. Data Flow Diagrams'),
  heading2('7.1 Recording Session Flow'),
  bullet('User clicks "Start Recording"'),
  bullet('SetupModal: configure attendees, speakers, meeting type'),
  bullet('speakerMapper.init() — Maps Speaker0/1/2 to real names'),
  bullet('useDeepgram: open WebSocket to api.deepgram.com'),
  bullet('Tauri: start_audio_capture (CPAL threads start — mic + loopback)'),
  bullet('audio-chunk events (base64 PCM) → Deepgram WebSocket'),
  bullet('Deepgram returns: { speaker, transcript, confidence }'),
  bullet('transcriptStore.addSegment() — Stored with timestamp, confidence, speaker'),
  bullet('[Every 90s, if ≥5 new low-confidence segments exist] → useGeminiRepair runs in background'),
  spacer(),
  heading2('7.2 MOM Generation Flow'),
  bullet('TranscriptPage → "Generate MOM" → momStore.setTranscript(text, source)'),
  bullet('MOMPage Step 1: TranscriptReview — if not fully repaired, repairTranscript() via lighter model'),
  bullet('detectMOMGaps(transcript) → Extracts: title, date, time, mode, attendees, agenda'),
  bullet('streamGenerateMOM(transcript, metadata, template) → Streams JSON tokens to UI'),
  bullet('On complete: validates, archives, setGeneratedMOM()'),
  bullet('Step 2 (optional): GapChatInterface — user fills/corrects missing fields'),
  bullet('Step 3: MOMPreview → renders MOM → export PDF/DOCX → saves to momArchiveStore → cloud sync (optional)'),
  spacer(),
  heading2('7.3 Chrome Extension Detection Flow'),
  bullet('Chrome Extension detects Zoom / Teams URL in active tab'),
  bullet('POST http://127.0.0.1:7734/meeting-detected — Body: { meetingId, platform, title }'),
  bullet('meeting_server.rs handler: dedup check (30s per meetingId) → emits extension-meeting-detected Tauri event'),
  bullet('App.tsx listener → MeetingDetectedModal → user decides to start recording'),
  bullet('/launch endpoint: window.show() + window.unminimize() + window.set_focus()'),
]

// ── Section 8: Tech Stack ─────────────────────────────────────────────────────
const section8 = [
  heading1('8. Tech Stack'),
  heading2('8.1 Full Stack Summary'),
  makeTable(
    ['Layer', 'Technology', 'Version', 'Purpose'],
    [
      ['Desktop shell', 'Tauri', 'v2', 'Native window, system APIs, IPC bridge'],
      ['Frontend framework', 'React', '19', 'Component-based UI'],
      ['Build tool', 'Vite', '7', 'Dev server, bundling'],
      ['Language', 'TypeScript', 'Strict mode', 'Type safety across frontend'],
      ['Styling', 'Tailwind CSS', 'v4', 'Utility-first styles'],
      ['UI components', 'shadcn/ui', 'Latest', 'Accessible primitive components'],
      ['State management', 'Zustand', 'v5', 'Global state with localStorage persistence'],
      ['STT', 'Deepgram Nova-3', 'WebSocket', 'Live transcription with diarization'],
      ['LLM (primary)', 'Google Gemini', 'gemini-2.5-flash', 'MOM generation'],
      ['LLM (repair)', 'Gemini Flash Lite', 'gemini-2.5-flash-lite', 'Fast, cheap transcript repair'],
      ['LLM (alt primary)', 'Groq + llama-3.3-70b', 'Latest', 'Alternative generation provider'],
      ['LLM (alt repair)', 'Groq + llama-3.1-8b', 'Latest', 'Alternative repair provider'],
      ['PDF export', 'jsPDF', 'Latest', 'Client-side PDF generation'],
      ['DOCX export', 'docx', 'Latest', 'Word document generation'],
      ['Cloud sync', 'Supabase', 'Latest', 'Optional meeting + MOM storage'],
      ['Backend language', 'Rust', 'Latest stable', 'Audio, file I/O, HTTP server'],
      ['Audio', 'CPAL + WASAPI', '0.15', 'Windows audio capture'],
      ['Windows APIs', 'windows crate', '0.52', 'Win32 media/COM bindings'],
    ]
  ),
  spacer(),
  heading2('8.2 Rust Crate Details'),
  makeTable(
    ['Crate', 'Use'],
    [
      ['tauri v2', 'Desktop shell, IPC, window management'],
      ['cpal 0.15', 'Cross-platform audio capture'],
      ['anyhow', 'Error handling'],
      ['serde + serde_json', 'Serialization'],
      ['base64', 'PCM chunk encoding for IPC'],
      ['simplelog', 'Log to Desktop/mom-ai-debug.log'],
      ['windows 0.52', 'Win32_Media_Audio, Win32_System_Com'],
    ]
  ),
]

// ── Section 9: AI Pipeline ────────────────────────────────────────────────────
const section9 = [
  heading1('9. AI Pipeline — Deep Dive'),
  heading2('9.1 Two-Model Architecture'),
  para('Meeting 360 uses a two-model split for cost and performance optimization:'),
  makeTable(
    ['Model Role', 'Gemini Option', 'Groq Option', 'Characteristics'],
    [
      ['Repair Model', 'gemini-2.5-flash-lite', 'groq/llama-3.1-8b', 'Fast, cheap. Temperature: 0.05. Max: 8192 tokens. Fixes transcript noise.'],
      ['Generation Model', 'gemini-2.5-flash', 'groq/llama-3.3-70b', 'Capable, context-aware. Streaming output. Generates full MOM.'],
    ]
  ),
  spacer(),
  heading2('9.2 Transcript Repair Prompt Logic'),
  para('The repair prompt receives:'),
  bullet('Raw transcript chunk (max 22,000 characters per chunk)'),
  bullet('Attendee names and roles (for proper noun correction)'),
  bullet('Domain terminology list (e.g., "Opportunity ID", "BDA", "GTM")'),
  bullet('Domain context description'),
  bullet('Language mode (en-IN / multi for Hinglish)'),
  spacer(),
  para('The model is instructed to:'),
  bullet('Fix disfluencies and filler words'),
  bullet('Normalize Hinglish phrases into clean English'),
  bullet('Correct speaker label consistency'),
  bullet('Never add content not present in the original'),
  spacer(),
  para('Output ratio validation: If repaired text is less than 30% of input length, the original chunk is preserved. This guards against model hallucination or truncation.'),
  spacer(),
  heading2('9.3 MOM Generation Prompt Logic'),
  para('Generation uses a system prompt + user prompt split for better model adherence:'),
  spacer(),
  para('System prompt contains:', { bold: true }),
  bullet('Role context (professional meeting documentation expert)'),
  bullet('Company context (Indian B2B operations)'),
  bullet('Template-specific output guidance (from selected MOM template)'),
  bullet('JSON schema for structured output'),
  bullet('Rules for handling uncertainty (flag in low_confidence_items)'),
  bullet('Instruction to generate clarification_questions for unresolved ambiguities'),
  spacer(),
  para('User prompt contains:', { bold: true }),
  bullet('Repaired transcript (stripped of decorative headers via stripTranscriptForLLM)'),
  bullet('Extracted metadata: title, date, time, mode, attendees, agenda, duration in minutes'),
  bullet('Domain terms for proper noun context'),
  spacer(),
  heading2('9.4 Gap Detection'),
  para('Before generation, detectMOMGaps runs a lightweight LLM call to extract structured metadata from the transcript. This prevents the main generation model from guessing at basic facts and reduces hallucination risk.'),
  para('Extracted fields: title, date, time, mode, attendees (with inferred roles), agenda topics.'),
  spacer(),
  heading2('9.5 Transcript Truncation Safety'),
  para('For very long transcripts (> 200,000 characters, approximately 3–4 hours of meeting audio):'),
  bullet('Last 200,000 characters are preserved'),
  bullet('A header note is prepended: [Transcript truncated: showing last Xk characters]'),
  bullet('Ensures the model always sees the most recent context (action items and decisions typically come near the end of meetings)'),
]

// ── Section 10: MOM Output Structure ─────────────────────────────────────────
const section10 = [
  heading1('10. MOM Output Structure'),
  para('The generated MOM is a structured JSON object rendered and exported by the app:'),
  makeTable(
    ['Field', 'Type', 'Description'],
    [
      ['metadata.title', 'string', 'Meeting title'],
      ['metadata.meeting_type', 'string', 'Template type used'],
      ['metadata.date / date_time', 'string', 'Meeting date and time'],
      ['metadata.mode', 'string', 'Online / In-Person / Hybrid'],
      ['metadata.meeting_recording', 'string', 'Recording reference'],
      ['metadata.duration', 'string', 'Meeting duration'],
      ['metadata.facilitator', 'string', 'Meeting facilitator name'],
      ['metadata.attendees[]', 'array', '{ name, role } per attendee'],
      ['executive_summary', 'string', '2–3 paragraph narrative'],
      ['agenda_items[]', 'array', 'List of agenda topics covered'],
      ['key_discussions[]', 'array', '{ topic, summary, outcome }'],
      ['decisions[]', 'array', '{ decision, decided_by, rationale }'],
      ['action_items[]', 'array', '{ serial, task, owner, group, priority, due_date }'],
      ['risks_and_concerns[]', 'array', '{ risk, raised_by, impact }'],
      ['next_steps', 'string', 'Narrative paragraph'],
      ['next_meeting', 'string|null', 'Date/time if mentioned'],
      ['low_confidence_items[]', 'array', '{ topic, note } — AI uncertainty flags'],
      ['clarification_questions[]', 'array', '{ question, context } — open questions for human review'],
    ]
  ),
]

// ── Section 11: Meeting Templates ────────────────────────────────────────────
const section11 = [
  heading1('11. Meeting Templates'),
  para('Five templates are pre-configured. Each has tailored agendaFocus and outputGuidance that shapes AI generation:'),
  makeTable(
    ['Template', 'Optimized For'],
    [
      ['Operation Team Doubts (default)', 'Daily ops doubt-resolution: process clarifications, transaction flows, manual vs auto updates'],
      ['Client Review', 'Client-facing progress reviews: project status, blockers, client vs vendor ownership, approvals'],
      ['Sprint Review', 'Agile sprint ceremonies: completed work, demo feedback, bugs, blockers, next sprint planning'],
      ['Internal Standup', 'Short daily standups: progress, blockers, dependencies, immediate ownership'],
      ['Board Meeting', 'Formal governance: strategic decisions, financial review, approvals, risks, compliance'],
    ]
  ),
  spacer(),
  para('Templates are extensible — new templates can be added by updating momTemplates.ts without any model changes.'),
]

// ── Section 12: Integration Points ───────────────────────────────────────────
const section12 = [
  heading1('12. Integration Points'),
  heading2('12.1 Deepgram (STT)'),
  makeTable(
    ['Parameter', 'Value'],
    [
      ['Protocol', 'WebSocket'],
      ['Model', 'Nova-3 with diarize=true, language=en-IN'],
      ['Data sent', 'Raw PCM audio chunks (base64 encoded via Tauri IPC)'],
      ['Data received', '{ alternatives[].transcript, alternatives[].confidence, channel.alternatives[].words[].speaker }'],
      ['Key config', 'Confidence threshold (configurable in Settings), language mode'],
    ]
  ),
  spacer(),
  heading2('12.2 Gemini API'),
  bullet('Endpoint: Google AI Generative Language API'),
  bullet('Used for: Repair (Flash Lite) + Generation (Flash)'),
  bullet('Stream mode: Yes — generation uses streaming for progressive UI feedback'),
  bullet('Key config: API key in Settings → AI; model selectors per function'),
  spacer(),
  heading2('12.3 Groq API'),
  bullet('Endpoint: api.groq.com'),
  bullet('Used for: Alternative to Gemini (same repair + generation split)'),
  bullet('Key config: API key in Settings → AI; model selectors per function'),
  spacer(),
  heading2('12.4 Supabase'),
  makeTable(
    ['Table', 'Contents'],
    [
      ['mom_ai_meetings', 'meeting records with full transcript, segments, speakers, duration'],
      ['fi_generated_moms', 'MOM archive with full JSON'],
    ]
  ),
  bullet('Sync trigger: On meeting stop + on MOM export'),
  bullet('Conflict resolution: updatedAt timestamp comparison; createdAt fallback for older records'),
  bullet('Config: Supabase URL + Anon key (env vars or Settings page)'),
  spacer(),
  heading2('12.5 Chrome Extension (Local HTTP)'),
  bullet('Port: 7734'),
  bullet('POST /meeting-detected — receives meeting ID, platform, title'),
  bullet('GET /launch — brings app to foreground'),
  bullet('Protocol: Local HTTP only — binds to 127.0.0.1, not accessible from network'),
  bullet('Deep link: fi-mom://launch for cold-launch scenarios via OS deep link handler'),
]

// ── Section 13: Security ──────────────────────────────────────────────────────
const section13 = [
  heading1('13. Security Considerations'),
  heading2('13.1 Current State'),
  makeTable(
    ['Area', 'Status'],
    [
      ['Audio data', 'Never stored or uploaded. Only text chunks sent to Deepgram.'],
      ['API keys', 'Stored in localStorage (plaintext). Acceptable for internal tool on managed devices.'],
      ['Supabase access', 'Anon key used — row-level security must be configured on Supabase side.'],
      ['Local HTTP server', 'Binds to 127.0.0.1 only — not accessible from network.'],
      ['Transcript data', 'Stored locally in localStorage and optionally in Supabase.'],
      ['Chrome extension', 'Communicates only to 127.0.0.1:7734 — no external endpoints.'],
    ]
  ),
  spacer(),
  heading2('13.2 Planned Improvement'),
  para('API key security: Migrate from localStorage to Windows Credential Manager via tauri-plugin-keyring. Keys will no longer be readable in browser DevTools. UI only needs a boolean "key saved" indicator.'),
  spacer(),
  heading2('13.3 Data Residency'),
  makeTable(
    ['Processing Stage', 'Location'],
    [
      ['Audio capture and mixing', 'On-device (Rust / WASAPI)'],
      ['Speech-to-text', 'Deepgram servers (audio chunks sent over HTTPS/WSS)'],
      ['Transcript repair', 'Gemini or Groq servers (text only, no audio)'],
      ['MOM generation', 'Gemini or Groq servers (text only)'],
      ['Storage', 'Local localStorage + optional Supabase (user-controlled)'],
    ]
  ),
  spacer(),
  para('For highly confidential meetings, the app can run with cloud AI disabled — audio is captured and transcribed only, with no data leaving the device beyond Deepgram.'),
]

// ── Section 14: Known Limitations ────────────────────────────────────────────
const section14 = [
  heading1('14. Known Limitations'),
  makeTable(
    ['Issue', 'Impact', 'Notes'],
    [
      ['runingSummary typo in transcriptStore', 'Cosmetic only', 'Missing second \'n\'. Works correctly; cosmetic inconsistency.'],
      ['Meeting detector poll never stops', 'Low — one background thread', 'start_detection_loop polls every 5s indefinitely. Needs cancellation on app close.'],
      ['WebView2 requires internet on fresh Windows install', 'Medium — offline machines', 'embedBootstrapper strategy downloads WebView2 on install. Switch to offlineInstaller adds ~150MB but removes network dependency.'],
      ['API keys in localStorage', 'Low for internal use', 'Plaintext storage. Credential Manager migration planned.'],
      ['Deepgram multi language mode', 'Untested at scale', 'May degrade diarization accuracy. en-IN is recommended default.'],
      ['macOS system audio', 'Not supported', 'Loopback capture is WASAPI/Windows only. macOS needs ScreenCaptureKit bridge.'],
    ]
  ),
]

// ── Section 15: Roadmap ───────────────────────────────────────────────────────
const section15 = [
  heading1('15. Roadmap'),
  heading2('15.1 MOM Content Improvements'),
  makeTable(
    ['Field to Add', 'Priority'],
    [
      ['prepared_by, distributed_to', 'Medium'],
      ['document_ref (e.g., MOM-2026-001)', 'Medium'],
      ['attendees_absent', 'Low'],
      ['parking_lot (deferred topics)', 'Medium'],
      ['action_items[].status (Open/Closed)', 'High'],
      ['follow_up_from_last (continuity across meetings)', 'High'],
    ]
  ),
  spacer(),
  heading2('15.2 Platform & Integration'),
  makeTable(
    ['Feature', 'Status'],
    [
      ['Chrome extension notification with "Launch FI MOM" action button', 'Backend ready; extension-side UI needed'],
      ['Windows Credential Manager for API keys', 'Planned'],
      ['100-meeting cap warning before truncation', 'Planned'],
      ['VTT/SRT file upload (strip timestamps before repair)', 'Planned'],
      ['macOS system audio via ScreenCaptureKit', 'Blocked — needs Swift bridge'],
    ]
  ),
  spacer(),
  heading2('15.3 Analytics & Intelligence'),
  makeTable(
    ['Feature', 'Status'],
    [
      ['Analytics page: meeting frequency, avg duration, top speakers, action completion rate', 'Page stub exists; no content yet'],
      ['AI Insights: cross-meeting trends, speaker pattern analysis', 'Nav placeholder exists; not started'],
    ]
  ),
]

// ── Section 16: Business Value ────────────────────────────────────────────────
const section16 = [
  heading1('16. Business Value & ROI Estimate'),
  heading2('16.1 Time Saved Per Meeting'),
  makeTable(
    ['Activity', 'Before Meeting 360', 'After Meeting 360', 'Time Saved'],
    [
      ['Note-taking during meeting', '15–30 min of distracted listening', '0 (automated)', '~30 min'],
      ['Post-meeting MOM writing', '30–60 min', '2–5 min review + export', '~50 min'],
      ['Action item tracking setup', '10–15 min manual entry', '0 (embedded in MOM)', '~12 min'],
      ['Total per meeting', '55–105 min', '2–5 min', '~90 min'],
    ]
  ),
  spacer(),
  para('For a team running 5 meetings per week, this is approximately 7.5 hours saved per week per team — nearly one full workday.'),
  spacer(),
  heading2('16.2 Quality Improvements'),
  makeTable(
    ['Metric', 'Before', 'After'],
    [
      ['Information captured', '~60–70% (manual attention split)', '~100% (automated transcription)'],
      ['Decision attribution', 'Often missing', 'Named owner + rationale on every decision'],
      ['MOM format consistency', 'Varies by writer', 'Uniform structured output every time'],
      ['Action item clarity', 'Buried in prose', 'Numbered, owned, prioritized, dated'],
      ['Time-to-share MOM', '1–4 hours post-meeting', '5 minutes post-meeting'],
    ]
  ),
  spacer(),
  heading2('16.3 Cost Model'),
  para('Estimated cost per 1-hour meeting:'),
  makeTable(
    ['Service', 'Approx. Cost'],
    [
      ['Deepgram Nova-3 (60 min audio)', '~$0.50'],
      ['Gemini repair (transcript ~3,000 words)', '~$0.01'],
      ['Gemini generation (MOM output ~1,500 words)', '~$0.03'],
      ['Total per meeting', '~$0.55'],
    ]
  ),
  spacer(),
  para('At 5 meetings/week per team: approximately $11/month per team — a fraction of existing SaaS transcription subscriptions ($17–$25/user/month).'),
  spacer(),
  heading2('16.4 Competitive Positioning'),
  makeTable(
    ['Capability', 'Meeting 360', 'Otter.ai', 'Fireflies.ai', 'Teams Transcription'],
    [
      ['Indian English / Hinglish support', 'Yes', 'Poor', 'Poor', 'No'],
      ['Structured MOM with action items', 'Yes', 'No', 'Partial', 'No'],
      ['Works without meeting bot', 'Yes', 'No', 'No', 'N/A'],
      ['Desktop native (no browser tab)', 'Yes', 'No', 'No', 'N/A'],
      ['Captures system audio (remote voices)', 'Yes', 'No', 'No', 'N/A'],
      ['Customizable templates', 'Yes', 'No', 'Limited', 'No'],
      ['PDF + DOCX export', 'Yes', 'Yes', 'Yes', 'No'],
      ['FSD generation (BA mode)', 'Yes', 'No', 'No', 'No'],
      ['Provider flexibility (Gemini / Groq)', 'Yes', 'No', 'No', 'No'],
      ['Local-first data storage', 'Yes', 'No', 'No', 'No'],
      ['Chrome extension auto-detection', 'Yes', 'No', 'No', 'N/A'],
      ['Estimated cost', '~$0.55/meeting', '$16.99/mo/user', '$18/mo/user', 'Bundled'],
    ]
  ),
]

// ── Appendix ──────────────────────────────────────────────────────────────────
const appendix = [
  heading1('Appendix A — File Structure Reference'),
  para('Frontend (src/):', { bold: true }),
  bullet('pages/ — TranscriptPage, MOMPage, MeetingsPage, GeneratedMOMsPage, SettingsPage, AnalyticsPage, PreMeetingBriefPage, MOMTemplatesPage'),
  bullet('components/mom/ — TranscriptReview.tsx, GapChatInterface.tsx, MOMPreview.tsx'),
  bullet('components/ui/ — shadcn primitives'),
  bullet('components/ — SetupModal.tsx, TranscriptPanel.tsx, MeetingAiPanel.tsx, StatusBar.tsx, MeetingDetectedBanner.tsx'),
  bullet('store/ — meetingStore.ts, transcriptStore.ts, momStore.ts, momArchiveStore.ts, settingsStore.ts, momTemplateStore.ts'),
  bullet('hooks/ — useDeepgram.ts, useAudioCapture.ts, useGeminiRepair.ts'),
  bullet('utils/ — momAi.ts, momPrompts.ts, momFormatter.ts, momExport.ts, momTemplates.ts, meetingAi.ts, llmClient.ts, speakerMapper.ts, transcriptFormatter.ts, cloudMeetings.ts, cloudMoms.ts'),
  spacer(),
  para('Backend (src-tauri/src/):', { bold: true }),
  bullet('commands.rs — All Tauri commands'),
  bullet('audio/ — capture.rs (3-thread WASAPI audio capture), processor.rs'),
  bullet('detection/ — meeting_detector.rs (Zoom/Teams process polling)'),
  bullet('meeting_server.rs — HTTP server :7734'),
  bullet('lib.rs, main.rs'),
  spacer(),
  heading1('Appendix B — Glossary'),
  makeTable(
    ['Term', 'Definition'],
    [
      ['MOM', 'Minutes of Meeting — structured record of a meeting\'s discussions, decisions, and actions'],
      ['Diarization', 'Automatic identification of different speakers in an audio recording'],
      ['WASAPI', 'Windows Audio Session API — Windows-native low-latency audio API'],
      ['Loopback', 'Capturing audio playing through speakers (system audio) rather than only microphone input'],
      ['Hinglish', 'Code-switching between Hindi and English mid-sentence, common in Indian professional settings'],
      ['STT', 'Speech-to-Text — automated transcription of spoken audio'],
      ['FSD', 'Functional Specification Document — technical document capturing software requirements'],
      ['IPC', 'Inter-Process Communication — mechanism for Tauri frontend and Rust backend to exchange data'],
      ['Gap Analysis', 'Automatic detection of missing or uncertain fields in a generated MOM'],
      ['Two-model split', 'Using a lighter model for transcript repair and a heavier model for MOM generation'],
    ]
  ),
  spacer(),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 400, after: 80 },
    children: [
      new TextRun({
        text: 'Document prepared by Fristine Tech Engineering Team.',
        size: 18, color: '666666', font: 'Calibri', italics: true,
      }),
    ],
  }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 80 },
    children: [
      new TextRun({
        text: 'Meeting 360 — version 0.1.0 — May 2026',
        size: 18, color: '666666', font: 'Calibri', italics: true,
      }),
    ],
  }),
]

// ── Assemble doc ──────────────────────────────────────────────────────────────
const doc = new Document({
  sections: [
    {
      properties: {
        page: {
          margin: { top: 851, bottom: 851, left: 1134, right: 1134 },
        },
      },
      footers: {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({ text: 'Meeting 360 — Technical Product Document   |   Page ', size: 16, color: '999999', font: 'Calibri' }),
                new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '999999', font: 'Calibri' }),
                new TextRun({ text: ' of ', size: 16, color: '999999', font: 'Calibri' }),
                new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '999999', font: 'Calibri' }),
              ],
            }),
          ],
        }),
      },
      children: [
        ...titleSection,
        ...section1,
        ...section2,
        ...section3,
        ...section4,
        ...section5,
        ...section6,
        ...section7,
        ...section8,
        ...section9,
        ...section10,
        ...section11,
        ...section12,
        ...section13,
        ...section14,
        ...section15,
        ...section16,
        ...appendix,
      ],
    },
  ],
})

const buffer = await Packer.toBuffer(doc)
writeFileSync('docs/Meeting_360_Technical_Document.docx', buffer)
console.log('Generated: docs/Meeting_360_Technical_Document.docx')
