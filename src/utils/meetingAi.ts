import type { TranscriptSegment } from '../store/transcriptStore'
import { useSettingsStore } from '../store/settingsStore'

const FALLBACK_MODEL = 'gemini-2.0-flash'

export interface MeetingSummary {
  keyDiscussion: string[]
  decisions: string[]
  blockers: string[]
  nextSteps: string[]
}

type SummarySegment = Pick<TranscriptSegment, 'speakerName' | 'text' | 'timestamp'>

interface MeetingAiContext {
  attendees?: Array<{ name: string; role: string }>
  domainTerms?: string[]
  domainContext?: string
}

const emptySummary: MeetingSummary = {
  keyDiscussion: [],
  decisions: [],
  blockers: [],
  nextSteps: [],
}

export function formatSegmentsForAi(segments: TranscriptSegment[]) {
  return segments
    .map(segment => `[${new Date(segment.timestamp).toLocaleTimeString()}] ${normalizeSpeakerName(segment.speakerName)}: ${segment.text}`)
    .join('\n')
}

export async function generateMeetingSummary(segments: TranscriptSegment[], geminiApiKey: string, context: MeetingAiContext = {}) {
  if (segments.length === 0) return emptySummary

  if (geminiApiKey.trim()) {
    try {
      const prompt = `You are FI MOM's meeting intelligence assistant for Indian professional meetings.

Use the attendee roles, domain terms, timestamps, and complete transcript to produce a grounded summary.

Return only:
{
  "keyDiscussion": ["..."],
  "decisions": ["..."],
  "blockers": ["..."],
  "nextSteps": ["..."]
}

Keep each item short, specific, and grounded only in the transcript.
Do not invent information. Preserve names and business terms exactly.

Meeting context: ${context.domainContext || 'General business meeting'}
Known attendees: ${formatAttendees(context.attendees)}
Domain terms: ${context.domainTerms?.length ? context.domainTerms.join(', ') : 'None provided'}

Transcript:
${formatSegmentsForAi(segments)}`

      const text = await callGemini(geminiApiKey, prompt, 0.2)
      const parsed = parseSummaryJson(text)
      if (parsed) return parsed
    } catch (err) {
      console.error('MOM AI summary failed, using local fallback:', err)
    }
  }

  return buildLocalSummary(segments)
}

export async function askMeetingAi(segments: TranscriptSegment[], question: string, geminiApiKey: string, context: MeetingAiContext = {}) {
  const cleanQuestion = question.trim()
  if (!cleanQuestion) return ''
  if (segments.length === 0) return 'No transcript is available yet.'

  if (geminiApiKey.trim()) {
    try {
      const prompt = `You are FI MOM's Gemini-powered meeting chat assistant.

Answer the user's question using only the transcript and meeting context below.
Accuracy rules:
- If the transcript does not contain the answer, say it was not mentioned.
- Include speaker names and timestamps when useful.
- Resolve references using attendee roles and domain terms.
- Keep the answer concise, formal, and specific.
- Do not invent decisions, deadlines, owners, or attendees.

Meeting context: ${context.domainContext || 'General business meeting'}
Known attendees: ${formatAttendees(context.attendees)}
Domain terms: ${context.domainTerms?.length ? context.domainTerms.join(', ') : 'None provided'}

Question: ${cleanQuestion}

Transcript:
${formatSegmentsForAi(segments)}`

      const text = await callGemini(geminiApiKey, prompt, 0.1)
      if (text.trim()) return text.trim()
    } catch (err) {
      console.error('MOM AI chat failed, using local fallback:', err)
    }
  }

  return answerLocally(segments, cleanQuestion)
}

export async function streamMeetingAiAnswer(
  segments: TranscriptSegment[],
  question: string,
  geminiApiKey: string,
  onDelta: (text: string) => void
) {
  const cleanQuestion = question.trim()
  if (!cleanQuestion) return ''
  if (segments.length === 0) return 'No transcript is available yet.'
  if (!geminiApiKey.trim()) throw new Error('Gemini API key is missing. Add it in Settings to use AI Meeting Chat.')

  const prompt = `You are an AI assistant analyzing a live meeting transcript.
Answer the user's question based ONLY on what was discussed in the transcript below.
Be concise, accurate, and specific. Cite speaker names when relevant.
If the answer is not in the transcript, say 'This was not discussed in the meeting.'
Do not hallucinate or add information not present.

Current transcript:
${formatSegmentsForAi(segments)}

User question: ${cleanQuestion}`

  const model = useSettingsStore.getState().geminiModel || FALLBACK_MODEL

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${geminiApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 3072 }
      })
    }
  )

  if (response.status === 429) throw new Error('Gemini rate limit reached. Wait a moment or switch to a different model in Settings → AI.')
  if (!response.ok) throw new Error(`Gemini stream failed: ${response.status} (model: ${model})`)
  if (!response.body) throw new Error('Gemini stream did not return a body.')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let fullText = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''

    for (const event of events) {
      const delta = parseGeminiSseText(event)
      if (!delta) continue
      fullText += delta
      onDelta(delta)
    }
  }

  const finalDelta = parseGeminiSseText(buffer)
  if (finalDelta) {
    fullText += finalDelta
    onDelta(finalDelta)
  }

  return fullText.trim()
}

export async function generateRunningMeetingSummary(
  previousSummary: string,
  segments: TranscriptSegment[],
  geminiApiKey: string
) {
  if (segments.length === 0) return previousSummary

  if (!geminiApiKey.trim()) {
    return formatSummaryForText(buildLocalSummary(segments))
  }

  const prompt = `You are summarizing a live business meeting in progress.
Given the transcript from the last 5 minutes, update the running meeting summary.

Previous summary (if any): ${previousSummary || 'None yet'}
New transcript segment: ${formatSegmentsForAi(segments)}

Generate a updated summary in 3-5 bullet points covering:
- Main topics discussed
- Any decisions made
- Any action items mentioned
- Any blockers or issues raised

Keep it concise. Use speaker names. Professional language only.`

  const text = await callGemini(geminiApiKey, prompt, 0.2)
  return text.trim()
}

async function callGemini(geminiApiKey: string, prompt: string, temperature: number) {
  const model = useSettingsStore.getState().geminiModel || FALLBACK_MODEL

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens: 3072 }
      })
    }
  )

  if (response.status === 429) throw new Error('Gemini rate limit reached. Wait a moment or switch to a different model in Settings → AI.')
  if (!response.ok) throw new Error(`Gemini request failed: ${response.status} (model: ${model})`)
  const data = await response.json()
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
}

function parseGeminiSseText(event: string) {
  return event
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trim())
    .filter(data => data && data !== '[DONE]')
    .map(data => {
      try {
        const json = JSON.parse(data)
        return json?.candidates?.[0]?.content?.parts
          ?.map((part: { text?: string }) => part.text ?? '')
          .join('') ?? ''
      } catch {
        return ''
      }
    })
    .join('')
}

function formatAttendees(attendees: MeetingAiContext['attendees']) {
  return attendees?.length
    ? attendees.map(attendee => attendee.role ? `${attendee.name} (${attendee.role})` : attendee.name).join(', ')
    : 'Unknown'
}

function parseSummaryJson(text: string): MeetingSummary | null {
  const jsonBlock = text.match(/\{[\s\S]*\}/)?.[0]
  if (!jsonBlock) return null

  try {
    const parsed = JSON.parse(jsonBlock)
    return {
      keyDiscussion: normalizeList(parsed.keyDiscussion),
      decisions: normalizeList(parsed.decisions),
      blockers: normalizeList(parsed.blockers),
      nextSteps: normalizeList(parsed.nextSteps),
    }
  } catch {
    return null
  }
}

function normalizeList(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.map(item => String(item).trim()).filter(Boolean).slice(0, 6)
}

export function buildLocalSummary(segments: SummarySegment[]): MeetingSummary {
  const cleanSegments = mergeSpeakerTurns(segments)
  const lines = cleanSegments.map(segment => `${segment.speakerName}: ${segment.text}`)
  const decisions = pickLines(lines, ['decide', 'decided', 'decision', 'approved', 'final', 'agreed'])
  const blockers = pickLines(lines, ['blocker', 'blocked', 'issue', 'risk', 'problem', 'stuck', 'delay'])
  const nextSteps = pickLines(lines, ['next', 'action', 'todo', 'follow up', 'deadline', 'assign', 'need to', 'tomorrow', 'today'])
  const agenda = pickLines(lines, ['agenda', 'discuss', 'plan', 'review', 'integrate', 'deploy', 'meeting'])
  const keyDiscussion = agenda.length ? agenda : lines.slice(0, 5)

  return {
    keyDiscussion: keyDiscussion.length ? keyDiscussion : ['Transcript captured, but there is not enough detail for a rich summary yet.'],
    decisions: decisions.length ? decisions : ['No explicit decisions detected yet.'],
    blockers: blockers.length ? blockers : ['No blockers detected yet.'],
    nextSteps: nextSteps.length ? nextSteps : ['No explicit next steps detected yet.'],
  }
}

function pickLines(lines: string[], keywords: string[]) {
  return lines
    .filter(line => keywords.some(keyword => line.toLowerCase().includes(keyword)))
    .slice(0, 5)
}

function answerLocally(segments: TranscriptSegment[], question: string) {
  const cleanSegments = mergeSpeakerTurns(segments)
  const lowerQuestion = question.toLowerCase()
  const summary = buildLocalSummary(cleanSegments)
  const mentionedMatch = lowerQuestion.match(/(?:who mentioned|mentioned|about)\s+([a-z0-9 ._-]+)/i)
  const speakerSummaryMatch = lowerQuestion.match(/summari[sz]e\s+(.+?)(?:'s| points| point|$)/i)
  const explicitSpeakerMatch = lowerQuestion.match(/speaker\s*(\d+)/i)

  if (lowerQuestion.includes('agenda')) {
    return formatAnswerList('Agenda / discussion found in the transcript:', summary.keyDiscussion)
  }

  if (lowerQuestion.includes('decision')) {
    return formatAnswerList('Decisions:', summary.decisions)
  }

  if (lowerQuestion.includes('deadline') || lowerQuestion.includes('date')) {
    const deadlines = findDeadlineLines(cleanSegments)
    return formatAnswerList('Deadlines discussed:', deadlines.length ? deadlines : ['No explicit deadlines were mentioned.'])
  }

  if (lowerQuestion.includes('blocker') || lowerQuestion.includes('blocked') || lowerQuestion.includes('risk')) {
    return formatAnswerList('Blockers:', summary.blockers)
  }

  if (lowerQuestion.includes('next step') || lowerQuestion.includes('action')) {
    return formatAnswerList('Next steps:', summary.nextSteps)
  }

  if (lowerQuestion.includes('who speak first') || lowerQuestion.includes('who spoke first') || lowerQuestion.includes('first speaker')) {
    const first = cleanSegments[0]
    return first ? `${first.speakerName} spoke first: "${first.text}"` : 'No speaker has been captured yet.'
  }

  if (speakerSummaryMatch || explicitSpeakerMatch) {
    const target = explicitSpeakerMatch?.[0] ?? speakerSummaryMatch?.[1] ?? ''
    const speakerTurns = findSpeakerTurns(cleanSegments, target)
    if (speakerTurns.length === 0) return `I could not find ${target.trim()} in the current transcript.`
    return formatAnswerList(`${speakerTurns[0].speakerName}'s points:`, speakerTurns.map(turn => turn.text).slice(0, 5))
  }

  if (mentionedMatch) {
    const term = mentionedMatch[1].trim().replace(/\?$/, '')
    const matches = cleanSegments.filter(segment => segment.text.toLowerCase().includes(term.toLowerCase()))
    if (matches.length === 0) return `${term} was not mentioned in the current transcript.`
    const speakers = Array.from(new Set(matches.map(segment => segment.speakerName)))
    return `${speakers.join(', ')} mentioned ${term}.\n${matches.slice(0, 3).map(segment => `${segment.speakerName}: ${segment.text}`).join('\n')}`
  }

  if (lowerQuestion.includes('summary') || lowerQuestion.includes('summarize')) {
    return [
      formatAnswerList('Key discussion:', summary.keyDiscussion),
      formatAnswerList('Decisions:', summary.decisions),
      formatAnswerList('Blockers:', summary.blockers),
      formatAnswerList('Next steps:', summary.nextSteps),
    ].join('\n\n')
  }

  const words = lowerQuestion
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 3 && !['what', 'were', 'made', 'summarize', 'mentioned', 'discussed'].includes(word))

  const matches = cleanSegments.filter(segment => {
    const text = `${segment.speakerName} ${segment.text}`.toLowerCase()
    return words.some(word => text.includes(word))
  })

  if (matches.length === 0) return 'I could not find that in the current transcript.'
  return matches.slice(0, 4).map(segment => `${segment.speakerName}: ${segment.text}`).join('\n')
}

function mergeSpeakerTurns(segments: SummarySegment[]) {
  const merged: Array<{ speakerName: string; text: string; timestamp: number }> = []

  segments.forEach(segment => {
    const speakerName = normalizeSpeakerName(segment.speakerName)
    const text = removeRepeatedSpeakerLabels(segment.text, speakerName)
    const last = merged[merged.length - 1]

    if (last?.speakerName === speakerName) {
      last.text = `${last.text} ${text}`.replace(/\s+/g, ' ').trim()
    } else {
      merged.push({ speakerName, text, timestamp: segment.timestamp })
    }
  })

  return merged
}

function normalizeSpeakerName(name: string) {
  return name.trim() || 'Unknown speaker'
}

function removeRepeatedSpeakerLabels(text: string, speakerName: string) {
  return text
    .replace(new RegExp(`\\b${escapeRegExp(speakerName)}\\s*:\\s*`, 'gi'), '')
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function formatAnswerList(title: string, items: string[]) {
  return `${title}\n${items.map(item => `- ${item}`).join('\n')}`
}

function formatSummaryForText(summary: MeetingSummary) {
  return [
    ...summary.keyDiscussion,
    ...summary.decisions,
    ...summary.nextSteps,
    ...summary.blockers,
  ]
    .filter(Boolean)
    .slice(0, 5)
    .map(item => `- ${item}`)
    .join('\n')
}

function findSpeakerTurns(segments: Array<{ speakerName: string; text: string }>, target: string) {
  const cleanTarget = target.toLowerCase().replace(/summari[sz]e|points?|speaker/g, '').trim()
  return segments.filter(segment => {
    const name = segment.speakerName.toLowerCase()
    return name.includes(cleanTarget) || cleanTarget.includes(name) || name === `speaker ${cleanTarget}`
  })
}

function findDeadlineLines(segments: Array<{ speakerName: string; text: string }>) {
  const deadlinePattern = /\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|deadline|due|by\s+\w+|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)\b/i
  return segments
    .filter(segment => deadlinePattern.test(segment.text))
    .map(segment => `${segment.speakerName}: ${segment.text}`)
    .slice(0, 5)
}
