import { callLLM } from './llmClient'

export interface SprintLiveAnalysis {
  completedStories: string[]
  blockedStories: string[]
  demoHighlights: string[]
  retroItems: { wentWell: string[]; toImprove: string[] }
  suggestedQuestions: string[]
}

export interface ClientReviewLiveAnalysis {
  approvedItems: string[]
  changeRequests: string[]
  pendingDecisions: string[]
  clientConcerns: string[]
  suggestedQuestions: string[]
}

export async function analyzeLiveTranscriptForSprintReview(
  transcriptChunk: string,
  meetingContext: string,
): Promise<SprintLiveAnalysis> {
  const prompt = `You are a live Sprint Review assistant. Extract key items from the latest transcript chunk.

MEETING CONTEXT: ${meetingContext || 'Sprint Review'}

LATEST TRANSCRIPT CHUNK:
---
${transcriptChunk.slice(0, 8000)}
---

Return ONLY valid JSON (no markdown, no explanation):
{
  "completedStories": ["user story or task confirmed as done — be specific"],
  "blockedStories": ["item blocked — include what the blocker is"],
  "demoHighlights": ["feature or item shown/presented in the demo"],
  "retroItems": {
    "wentWell": ["positive outcome or practice that worked this sprint"],
    "toImprove": ["pain point or process improvement raised"]
  },
  "suggestedQuestions": ["3-4 specific follow-up questions Scrum Master should ask NOW"]
}

Rules:
- Extract only from this transcript chunk — do not invent
- Max 6 items per array
- completedStories: include only items explicitly marked done/accepted/closed
- blockedStories: include the blocker reason concisely
- suggestedQuestions: focus on unresolved blockers, missing acceptance criteria, unclear owners`

  const raw = await callLLM(prompt, { temperature: 0.2, maxOutputTokens: 2048 })
  try {
    return normalizeSprintAnalysis(tryParseJson(raw))
  } catch {
    return emptySprintAnalysis()
  }
}

export async function analyzeLiveTranscriptForClientReview(
  transcriptChunk: string,
  meetingContext: string,
): Promise<ClientReviewLiveAnalysis> {
  const prompt = `You are a live Client Review assistant. Track client decisions, approvals, and concerns from the latest transcript chunk.

MEETING CONTEXT: ${meetingContext || 'Client Review'}

LATEST TRANSCRIPT CHUNK:
---
${transcriptChunk.slice(0, 8000)}
---

Return ONLY valid JSON (no markdown, no explanation):
{
  "approvedItems": ["feature or deliverable explicitly approved by client"],
  "changeRequests": ["change or addition explicitly requested by client — be specific"],
  "pendingDecisions": ["item raised but not yet decided — needs client follow-up"],
  "clientConcerns": ["concern, risk, or issue raised by client"],
  "suggestedQuestions": ["3-4 specific follow-up questions to clarify client expectations NOW"]
}

Rules:
- Extract only from this transcript chunk — do not invent
- Max 6 items per array
- approvedItems: require explicit confirmation (approved/confirmed/agreed/looks good/yes)
- changeRequests: include who requested and what they want
- suggestedQuestions: focus on ambiguous decisions and items awaiting client response`

  const raw = await callLLM(prompt, { temperature: 0.2, maxOutputTokens: 2048 })
  try {
    return normalizeClientReviewAnalysis(tryParseJson(raw))
  } catch {
    return emptyClientReviewAnalysis()
  }
}

function normalizeSprintAnalysis(raw: unknown): SprintLiveAnalysis {
  const r = (raw ?? {}) as Record<string, unknown>
  const retro = (r.retroItems ?? {}) as Record<string, unknown>
  return {
    completedStories: ensureStringArray(r.completedStories),
    blockedStories: ensureStringArray(r.blockedStories),
    demoHighlights: ensureStringArray(r.demoHighlights),
    retroItems: {
      wentWell: ensureStringArray(retro.wentWell),
      toImprove: ensureStringArray(retro.toImprove),
    },
    suggestedQuestions: ensureStringArray(r.suggestedQuestions),
  }
}

function emptySprintAnalysis(): SprintLiveAnalysis {
  return {
    completedStories: [],
    blockedStories: [],
    demoHighlights: [],
    retroItems: { wentWell: [], toImprove: [] },
    suggestedQuestions: [],
  }
}

function normalizeClientReviewAnalysis(raw: unknown): ClientReviewLiveAnalysis {
  const r = (raw ?? {}) as Record<string, unknown>
  return {
    approvedItems: ensureStringArray(r.approvedItems),
    changeRequests: ensureStringArray(r.changeRequests),
    pendingDecisions: ensureStringArray(r.pendingDecisions),
    clientConcerns: ensureStringArray(r.clientConcerns),
    suggestedQuestions: ensureStringArray(r.suggestedQuestions),
  }
}

function emptyClientReviewAnalysis(): ClientReviewLiveAnalysis {
  return {
    approvedItems: [],
    changeRequests: [],
    pendingDecisions: [],
    clientConcerns: [],
    suggestedQuestions: [],
  }
}

function ensureStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map(item => String(item)).filter(s => s.trim().length > 0)
}

function tryParseJson(text: string): unknown {
  const t = text.trim()
  try { return JSON.parse(t) } catch { /* continue */ }
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try { return JSON.parse(t.slice(start, end + 1)) } catch { /* continue */ }
  }
  throw new Error('JSON parse failed')
}
