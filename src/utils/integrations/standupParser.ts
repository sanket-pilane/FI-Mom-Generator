// Extracts per-attendee standup data from a meeting transcript.
// Constrained to the known attendee list (from MOM metadata) for accuracy.
// Returns one entry per attendee even if they didn't speak — fields marked "Did not share".

import { callLLM, isLLMConfigured } from '../llmClient'

export interface StandupEntry {
  attendee: string
  yesterday: string
  today: string
  blockers: string
  notes: string         // anything else the attendee mentioned worth capturing
}

export interface StandupParseResult {
  date: string          // YYYY-MM-DD
  entries: StandupEntry[]
}

const MAX_TRANSCRIPT_CHARS = 80_000

const SYSTEM_PROMPT = `You are an extractor for daily standup meetings.

Read the transcript and produce ONE structured entry per attendee from the provided list.

For each attendee, capture:
- "yesterday": what the attendee said they did recently (past tense, 1-2 sentences). Use the speaker's own words, condensed.
- "today": what they plan to do next (1-2 sentences).
- "blockers": specific blockers, dependencies, or risks mentioned. "None" if not mentioned.
- "notes": other meaningful context (decisions, questions raised, side discussions, follow-ups). "—" if nothing extra.

Rules:
- Match speakers to the attendee list by name (handle minor spelling/case variations).
- If an attendee did not speak or said nothing standup-relevant, mark yesterday/today/blockers as "Did not share" and notes as "—".
- Be concrete — keep speaker's specific tasks, ticket IDs, names, deadlines.
- Never invent content. If unsure, say "—".
- Return ONLY valid JSON, no markdown fences, no commentary.`

interface RawStandupItem {
  attendee?: unknown
  yesterday?: unknown
  today?: unknown
  blockers?: unknown
  notes?: unknown
}

export async function parseStandupFromTranscript(
  transcript: string,
  meetingDate: number,
  attendeeNames: string[],
): Promise<StandupParseResult> {
  const date = formatDate(meetingDate)
  const cleanedAttendees = attendeeNames.map(name => name.trim()).filter(Boolean)

  if (!isLLMConfigured() || !transcript.trim() || cleanedAttendees.length === 0) {
    return { date, entries: cleanedAttendees.map(emptyEntry) }
  }

  const truncated = transcript.length > MAX_TRANSCRIPT_CHARS
    ? transcript.slice(-MAX_TRANSCRIPT_CHARS)
    : transcript

  const userPrompt = `Attendees (use these exact names):
${cleanedAttendees.map(name => `- ${name}`).join('\n')}

Transcript:
---
${truncated}
---

Return JSON in this exact shape (one entry per attendee above, in the same order):
{ "items": [ { "attendee": "string", "yesterday": "string", "today": "string", "blockers": "string", "notes": "string" } ] }`

  try {
    const raw = await callLLM(userPrompt, {
      temperature: 0.05,
      maxOutputTokens: 6144,
      jsonMode: true,
      systemInstruction: SYSTEM_PROMPT,
    })

    const parsed = safeParseJson(raw)
    const items: RawStandupItem[] = Array.isArray(parsed?.items) ? parsed.items : []

    // Map LLM output back onto known attendee list — guarantees one entry per attendee
    const byName = new Map<string, RawStandupItem>()
    for (const item of items) {
      const key = stringOrEmpty(item?.attendee).toLowerCase()
      if (key) byName.set(key, item)
    }

    const entries = cleanedAttendees.map((name): StandupEntry => {
      const match = byName.get(name.toLowerCase())
      if (!match) return emptyEntry(name)
      return {
        attendee: name,
        yesterday: stringOrEmpty(match.yesterday) || 'Did not share',
        today: stringOrEmpty(match.today) || 'Did not share',
        blockers: stringOrEmpty(match.blockers) || 'None',
        notes: stringOrEmpty(match.notes) || '—',
      }
    })

    return { date, entries }
  } catch (err) {
    console.error('[standupParser] LLM call failed:', err)
    return { date, entries: cleanedAttendees.map(emptyEntry) }
  }
}

function emptyEntry(name: string): StandupEntry {
  return { attendee: name, yesterday: 'Did not share', today: 'Did not share', blockers: 'None', notes: '—' }
}

function stringOrEmpty(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim()
}

function formatDate(timestamp: number): string {
  const d = new Date(timestamp)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function safeParseJson(raw: string): { items?: unknown } {
  if (!raw?.trim()) return {}
  const cleaned = raw.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim()
  try { return JSON.parse(cleaned) } catch { /* try slice */ }
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start !== -1 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)) } catch { /* give up */ }
  }
  return {}
}
