import type { TranscriptSegment } from '../store/transcriptStore'

export interface MeetingSummary {
  keyDiscussion: string[]
  decisions: string[]
  blockers: string[]
  nextSteps: string[]
}

const emptySummary: MeetingSummary = {
  keyDiscussion: [],
  decisions: [],
  blockers: [],
  nextSteps: [],
}

export function formatSegmentsForAi(segments: TranscriptSegment[]) {
  return segments
    .map(segment => `${segment.speakerName}: ${segment.text}`)
    .join('\n')
}

export async function generateMeetingSummary(segments: TranscriptSegment[], geminiApiKey: string) {
  if (segments.length === 0) return emptySummary

  if (geminiApiKey.trim()) {
    try {
      const prompt = `Summarize this meeting transcript into strict JSON.

Return only:
{
  "keyDiscussion": ["..."],
  "decisions": ["..."],
  "blockers": ["..."],
  "nextSteps": ["..."]
}

Keep each item short, specific, and grounded only in the transcript.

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

export async function askMeetingAi(segments: TranscriptSegment[], question: string, geminiApiKey: string) {
  const cleanQuestion = question.trim()
  if (!cleanQuestion) return ''
  if (segments.length === 0) return 'No transcript is available yet.'

  if (geminiApiKey.trim()) {
    try {
      const prompt = `You are a meeting assistant. Answer the question using only this transcript.
If the transcript does not contain the answer, say that it was not mentioned.
Keep the answer concise and include speaker names when useful.

Question: ${cleanQuestion}

Transcript:
${formatSegmentsForAi(segments)}`

      const text = await callGemini(geminiApiKey, prompt, 0.2)
      if (text.trim()) return text.trim()
    } catch (err) {
      console.error('MOM AI chat failed, using local fallback:', err)
    }
  }

  return answerLocally(segments, cleanQuestion)
}

async function callGemini(geminiApiKey: string, prompt: string, temperature: number) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens: 1536 }
      })
    }
  )

  if (!response.ok) throw new Error(`Gemini request failed: ${response.status}`)
  const data = await response.json()
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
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

function buildLocalSummary(segments: TranscriptSegment[]): MeetingSummary {
  const lines = segments.map(segment => `${segment.speakerName}: ${segment.text}`)
  const decisions = pickLines(lines, ['decide', 'decided', 'decision', 'approved', 'final', 'agreed'])
  const blockers = pickLines(lines, ['blocker', 'blocked', 'issue', 'risk', 'problem', 'stuck', 'delay'])
  const nextSteps = pickLines(lines, ['next', 'action', 'todo', 'follow up', 'deadline', 'assign', 'need to'])
  const keyDiscussion = lines.slice(0, 4)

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
  const words = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 3 && !['what', 'were', 'made', 'summarize', 'mentioned', 'discussed'].includes(word))

  if (words.length === 0 && question.toLowerCase().includes('decision')) {
    return buildLocalSummary(segments).decisions.join('\n')
  }

  const matches = segments.filter(segment => {
    const text = `${segment.speakerName} ${segment.text}`.toLowerCase()
    return words.some(word => text.includes(word))
  })

  if (matches.length === 0) return 'I could not find that in the current transcript.'
  return matches.slice(0, 4).map(segment => `${segment.speakerName}: ${segment.text}`).join('\n')
}
