import type { TranscriptSegment } from '../store/transcriptStore'
import { callLLM, streamLLM, isLLMConfigured } from './llmClient'

export interface MeetingSummary {
  keyDiscussion: string[]
  decisions: string[]
  blockers: string[]
  nextSteps: string[]
}

export async function generateTitleFromTranscript(apiKey: string, transcriptText: string): Promise<string> {
  if (!apiKey || !transcriptText.trim()) return ''
  try {
    const prompt = `Based on the following meeting transcript, generate a very short, meaningful, and professional title for the meeting (max 5-6 words). Do NOT include dates, the word "meeting", or quotation marks. Only output the title.\n\nTranscript:\n${transcriptText.substring(0, 15000)}`
    const title = await callLLM(prompt, { temperature: 0.3, maxOutputTokens: 64 })
    return title.trim().replace(/^"|"$/g, '')
  } catch (err) {
    console.error('Failed to generate title:', err)
    return ''
  }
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

const STOP_WORDS = new Set([
  'what', 'is', 'the', 'a', 'of', 'and', 'about', 'for', 'we', 'did', 'to', 'in', 'on', 'at', 'how', 'why',
  'who', 'where', 'when', 'which', 'whom', 'whose', 'this', 'that', 'these', 'those', 'am', 'are', 'was',
  'were', 'be', 'been', 'being', 'have', 'has', 'had', 'having', 'do', 'does', 'did', 'doing', 'but',
  'if', 'or', 'because', 'as', 'until', 'while', 'than', 'then', 'so', 'can', 'will', 'just', 'should',
  'would', 'could', 'me', 'my', 'myself', 'we', 'our', 'ours', 'ourselves', 'you', 'your', 'yours',
  'yourself', 'yourselves', 'he', 'him', 'his', 'himself', 'she', 'her', 'hers', 'herself', 'it', 'its',
  'itself', 'they', 'them', 'their', 'theirs', 'themselves'
])

export function retrieveRelevantSegments(
  segments: TranscriptSegment[],
  query: string,
  _maxResults = 25
): TranscriptSegment[] {
  // Adaptive Context: if small/medium transcript (< 800 segments), return all segments
  if (segments.length < 800) {
    return segments
  }

  // Large transcript (> 800 segments): retrieve up to 150 segments
  const limit = 150

  const queryTokens = query
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter(t => t.length > 1 && !STOP_WORDS.has(t))

  if (queryTokens.length === 0) {
    return segments.slice(-limit)
  }

  const chunkSize = 5
  const step = 2
  const scoredChunks: Array<{ score: number; startIndex: number }> = []

  for (let i = 0; i < segments.length; i += step) {
    const chunk = segments.slice(i, i + chunkSize)
    if (chunk.length === 0) break

    let score = 0
    const chunkText = chunk.map(s => `${s.speakerName} ${s.text}`.toLowerCase()).join(' ')

    for (const token of queryTokens) {
      if (chunkText.includes(token)) {
        const regex = new RegExp(`\\b${token}\\b`, 'g')
        const matches = chunkText.match(regex)
        score += matches ? matches.length : 1
      }
    }

    if (score > 0) {
      scoredChunks.push({ score, startIndex: i })
    }
  }

  scoredChunks.sort((a, b) => b.score - a.score)

  const selectedSegments = new Set<TranscriptSegment>()
  
  // Always include the last 15 segments to maintain immediate context
  const lastSegments = segments.slice(-15)
  lastSegments.forEach(s => selectedSegments.add(s))

  for (const item of scoredChunks) {
    if (selectedSegments.size >= limit) break
    const chunk = segments.slice(item.startIndex, item.startIndex + chunkSize)
    chunk.forEach(s => {
      if (selectedSegments.size < limit) {
        selectedSegments.add(s)
      }
    })
  }

  return Array.from(selectedSegments).sort((a, b) => a.timestamp - b.timestamp)
}

export async function generateMeetingSummary(segments: TranscriptSegment[], _geminiApiKey: string, context: MeetingAiContext = {}) {
  if (segments.length === 0) return emptySummary

  if (isLLMConfigured()) {
    try {
      const prompt = `You are Meeting 360's meeting intelligence assistant for Indian professional meetings.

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

      const text = await callLLM(prompt, { temperature: 0.2, maxOutputTokens: 3072 })
      const parsed = parseSummaryJson(text)
      if (parsed) return parsed
    } catch (err) {
      console.error('MOM AI summary failed, using local fallback:', err)
    }
  }

  return buildLocalSummary(segments)
}

export async function askMeetingAi(segments: TranscriptSegment[], question: string, _geminiApiKey: string, context: MeetingAiContext = {}) {
  const cleanQuestion = question.trim()
  if (!cleanQuestion) return ''
  if (segments.length === 0) return 'No transcript is available yet.'

  if (isLLMConfigured()) {
    try {
      const prompt = `You are Meeting 360's AI-powered meeting chat assistant.

Answer the user's question using only the transcript and meeting context below.
Accuracy rules:
- If the transcript does not contain the answer, say "I could not find a reference to that in the provided transcript context."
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

      const text = await callLLM(prompt, { temperature: 0.1, maxOutputTokens: 3072 })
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
  _geminiApiKey: string,
  onDelta: (text: string) => void,
  runningSummary?: string,
  chatHistory: string[] = []
) {
  const cleanQuestion = question.trim()
  if (!cleanQuestion) return ''
  if (segments.length === 0) return 'No transcript is available yet.'
  if (!isLLMConfigured()) throw new Error('No AI provider configured. Add an API key in Settings → AI to use AI Meeting Chat.')

  // Expand retrieval query with last 3 turns of chat history if available
  let retrievalQuery = cleanQuestion
  if (chatHistory && chatHistory.length > 0) {
    retrievalQuery = `${cleanQuestion} ${chatHistory.slice(-3).join(' ')}`
  }

  const truncated = retrieveRelevantSegments(segments, retrievalQuery, 25)
  const wasTruncated = truncated.length < segments.length
  const trimNote = wasTruncated
    ? `[Showing relevant excerpts from ${segments.length} total transcript segments]\n`
    : ''

  const systemInstruction = `You are an AI assistant analyzing a live meeting transcript.
Answer the user's question based ONLY on the provided transcript segments.
Be concise, accurate, and specific. Cite speaker names and timestamps when relevant.
If the answer is not in the segments, say "I could not find a reference to that in the provided transcript context."
Do not hallucinate or add information not present in the segments.`

  const summaryContext = runningSummary && runningSummary.trim()
    ? `Meeting summary so far:\n${runningSummary}\n\n`
    : ''

  const prompt = `${trimNote}${summaryContext}Current transcript excerpts:\n${formatSegmentsForAi(truncated)}\n\nUser question: ${cleanQuestion}`

  return streamLLM(prompt, { temperature: 0.1, maxOutputTokens: 3072, systemInstruction, providerOverride: 'gemini' }, onDelta)
}

export async function generateRunningMeetingSummary(
  previousSummary: string,
  segments: TranscriptSegment[],
  _geminiApiKey: string
) {
  if (segments.length === 0) return previousSummary

  if (!isLLMConfigured()) {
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

  const text = await callLLM(prompt, { temperature: 0.2, maxOutputTokens: 3072 })
  return text.trim()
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

export async function streamThreadAiAnswer(
  linkedMeetings: any[],
  question: string,
  onDelta: (delta: string) => void,
) {
  const cleanQuestion = question.trim()
  if (!cleanQuestion) return ''
  if (linkedMeetings.length === 0) return 'No meetings in this thread yet.'
  if (!isLLMConfigured()) throw new Error('No AI provider configured. Add an API key in Settings → AI to use Thread AI Chat.')

  const allSegments: any[] = []
  linkedMeetings.forEach(meeting => {
    const title = meeting.title || 'Meeting'
    const dateStr = new Date(meeting.startedAt ?? meeting.createdAt).toLocaleDateString()
    meeting.segments.forEach((seg: any) => {
      allSegments.push({
        ...seg,
        text: `[Meeting: ${title} (${dateStr})] ${seg.speakerName}: ${seg.text}`
      })
    })
  })

  if (allSegments.length === 0) return 'No transcripts available in this thread.'

  const truncated = retrieveRelevantSegments(allSegments, cleanQuestion, 35)

  const systemInstruction = `You are FI MOM, an AI assistant analyzing a thread of connected business meetings.
Answer the user's question based ONLY on the provided meeting transcript segments.
Be concise, accurate, and specific. Cite which meeting, speaker names, and dates the information comes from.
If the answer is not in the segments, say "This was not discussed in the meeting thread."
Do not hallucinate or add information not present in the segments.`

  const prompt = `Current meeting thread transcript excerpts:\n${truncated.map(s => s.text).join('\n')}\n\nUser question: ${cleanQuestion}`

  return streamLLM(prompt, { temperature: 0.1, maxOutputTokens: 3072, systemInstruction, providerOverride: 'gemini' }, onDelta)
}

export async function resolveSpeakersViaLLM(
  segments: Array<{ id: string; speakerName: string; text: string }>,
  attendees: Array<{ name: string; role: string; email?: string }>
): Promise<Record<string, string>> {
  if (segments.length === 0 || attendees.length === 0) return {}
  if (!isLLMConfigured()) return {}

  const transcriptText = segments
    .map(s => `Segment ID: ${s.id} | Speaker: ${s.speakerName} | Text: ${s.text}`)
    .join('\n')

  const attendeesText = attendees
    .map(a => `- Name: ${a.name}, Role: ${a.role || 'Attendee'}, Email: ${a.email || 'N/A'}`)
    .join('\n')

  const prompt = `You are an expert meeting assistant analyzing a transcript to resolve unknown speaker identities (e.g. "Speaker 0", "Speaker 1", etc.) to real names from the attendee list.

Here is the list of known attendees:
${attendeesText}

Here is the transcript:
${transcriptText}

Instructions:
1. Examine conversational clues in the transcript (e.g. greetings like "Hi Amit", responses, task assignments, self-introductions, etc.) to figure out which Speaker ID corresponds to which attendee name.
2. Return a JSON object mapping the exact current speaker labels (as they appear in the transcript, e.g. "Speaker 0", "Speaker 1") to their resolved real names from the attendee list.
3. Only map speakers when you are confident based on context.
4. Do not invent names; only use names from the known attendee list.
5. Return ONLY a valid JSON object in the following format, with no explanation or markdown wrappers:
{
  "Speaker 0": "Pritam",
  "Speaker 1": "Amit"
}

JSON:`

  try {
    const response = await callLLM(prompt, { temperature: 0.1, maxOutputTokens: 2048, jsonMode: true })
    const jsonBlock = response.match(/\{[\s\S]*\}/)?.[0]
    if (jsonBlock) {
      return JSON.parse(jsonBlock)
    }
  } catch (err) {
    console.error('[FI-MOM] Speaker resolution via LLM failed:', err)
  }
  return {}
}

