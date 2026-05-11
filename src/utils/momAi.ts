import { MOM_PROMPTS } from './momPrompts'
import type { GapAnalysis, GapQuestion } from '../store/momStore'
import { buildMOMGenerationPrompt, buildPreMeetingBriefPrompt, type MOMGenerationPromptData } from './momPrompts'
import type { GeneratedMOM, MOMActionItem } from './momFormatter'
import { useSettingsStore } from '../store/settingsStore'

const FALLBACK_GEMINI_MODEL = 'gemini-2.0-flash'
const MAX_TRANSCRIPT_CHARS = 200_000

// JSON schema for Gemini structured output — guarantees valid JSON and eliminates parseJson failures.
// responseMimeType + responseSchema is supported on Nova-3, gemini-2.0-flash, and gemini-1.5+.
const MOM_JSON_SCHEMA = {
  type: 'object',
  properties: {
    meetingTitle: { type: 'string' },
    meetingDate: { type: 'string' },
    meetingTime: { type: 'string' },
    mode: { type: 'string' },
    meetingRecording: { type: 'string' },
    attendees: {
      type: 'array',
      items: { type: 'object', properties: { name: { type: 'string' }, role: { type: 'string' } } },
    },
    agenda: { type: 'array', items: { type: 'string' } },
    pointsDiscussed: {
      type: 'array',
      items: {
        type: 'object',
        properties: { topic: { type: 'string' }, discussion: { type: 'string' }, outcome: { type: 'string' } },
      },
    },
    decisions: {
      type: 'array',
      items: {
        type: 'object',
        properties: { decision: { type: 'string' }, owner: { type: 'string' }, reason: { type: 'string' } },
      },
    },
    actionItemsVendor: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          serial: { type: 'integer' },
          task: { type: 'string' },
          owner: { type: 'string' },
          priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
        },
      },
    },
    actionItemsClient: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          serial: { type: 'integer' },
          task: { type: 'string' },
          owner: { type: 'string' },
          priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
        },
      },
    },
    nextMeetingDate: { type: 'string' },
  },
}

interface MOMContext {
  geminiApiKey: string
  attendees: Array<{ name: string; role: string }>
  domainTerms: string[]
  domainContext: string
}

function truncateTranscriptIfNeeded(transcript: string): { text: string; truncated: boolean } {
  if (transcript.length <= MAX_TRANSCRIPT_CHARS) return { text: transcript, truncated: false }

  const kept = transcript.slice(-MAX_TRANSCRIPT_CHARS)
  const firstNewline = kept.indexOf('\n')
  const trimmed = firstNewline > 0 ? kept.slice(firstNewline + 1) : kept
  const note = `[Transcript truncated: showing last ${Math.round(trimmed.length / 1000)}k characters of a ${Math.round(transcript.length / 1000)}k character transcript]\n\n`
  return { text: note + trimmed, truncated: true }
}

export async function repairTranscriptForMOM(transcript: string, context: MOMContext) {
  const { text } = truncateTranscriptIfNeeded(transcript)
  const languageMode = useSettingsStore.getState().language
  const prompt = MOM_PROMPTS.transcriptRepair({
    transcript: text,
    attendees: context.attendees,
    domainTerms: context.domainTerms,
    domainContext: context.domainContext,
    languageMode,
  })
  const repaired = await callGemini(context.geminiApiKey, prompt, 0.05, 8192)
  return repaired.trim() || transcript
}

export async function detectMOMGaps(repairedTranscript: string, geminiApiKey: string): Promise<GapAnalysis> {
  const { text } = truncateTranscriptIfNeeded(repairedTranscript)
  const raw = await callGemini(geminiApiKey, MOM_PROMPTS.gapDetection(text), 0.1, 8192)
  try {
    return normalizeGapAnalysis(parseJson(raw))
  } catch {
    // Gemini returned non-JSON (quota error, safety block, truncated output).
    // Return empty analysis — user fills all gaps manually in Step 2.
    return normalizeGapAnalysis({})
  }
}

export async function lookupGapFieldInTranscript(transcript: string, question: GapQuestion, geminiApiKey: string) {
  const { text } = truncateTranscriptIfNeeded(transcript)
  return lookupFieldInText(text, question, geminiApiKey)
}

export async function batchLookupGapFields(
  transcript: string,
  questions: GapQuestion[],
  geminiApiKey: string,
): Promise<Record<string, string>> {
  if (!questions.length) return {}
  const { text } = truncateTranscriptIfNeeded(transcript)
  const results = await Promise.allSettled(
    questions.map(q => lookupFieldInText(text, q, geminiApiKey).then(v => ({ id: q.id, value: v })))
  )
  const resolved: Record<string, string> = {}
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value.value) {
      resolved[result.value.id] = result.value.value
    }
  }
  return resolved
}

async function lookupFieldInText(text: string, question: GapQuestion, geminiApiKey: string): Promise<string> {
  const raw = await callGemini(geminiApiKey, MOM_PROMPTS.fieldLookup(text, question.field, question.question), 0.05, 512)
  try {
    const parsed = parseJson(raw)
    const found = Boolean(parsed?.found)
    const value = typeof parsed?.value === 'string' ? parsed.value.trim() : ''
    return found && value ? value : ''
  } catch {
    return '' // field not found — question will be asked to user
  }
}

export async function generateFinalMOM(data: MOMGenerationPromptData, geminiApiKey: string): Promise<GeneratedMOM> {
  if (!geminiApiKey.trim()) throw new Error('Gemini API key is missing.')

  const truncated = truncateTranscriptIfNeeded(data.transcript ?? '')
  const languageMode = useSettingsStore.getState().language
  const safeData: MOMGenerationPromptData = {
    ...(truncated.truncated ? { ...data, transcript: truncated.text } : data),
    languageMode,
  }

  const model = useSettingsStore.getState().geminiModel || FALLBACK_GEMINI_MODEL

  // Use Gemini JSON mode with responseSchema — guarantees valid structured JSON output
  // and eliminates the parseJson failure path (Known Bug #2).
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildMOMGenerationPrompt(safeData) }] }],
        generationConfig: {
          temperature: 0.05,
          maxOutputTokens: 8192,
          responseMimeType: 'application/json',
          responseSchema: MOM_JSON_SCHEMA,
        },
      }),
    },
  )

  if (response.status === 429) throw new Error('Gemini rate limit reached. Wait a moment or switch to a different model in Settings → AI.')
  if (!response.ok) throw new Error(`Gemini request failed: ${response.status} (model: ${model})`)

  const result = await response.json()
  const raw = result?.candidates?.[0]?.content?.parts?.[0]?.text || ''

  // JSON mode returns valid JSON directly — no markdown wrapper to strip.
  // Fallback to parseJson for models that don't support responseSchema.
  try {
    return normalizeGeneratedMOM(JSON.parse(raw))
  } catch {
    return normalizeGeneratedMOM(parseJson(raw))
  }
}

export async function streamGenerateMOM(
  data: MOMGenerationPromptData,
  geminiApiKey: string,
  onProgress: (message: string) => void,
): Promise<GeneratedMOM> {
  if (!geminiApiKey.trim()) throw new Error('Gemini API key is missing.')

  const truncated = truncateTranscriptIfNeeded(data.transcript ?? '')
  const languageMode = useSettingsStore.getState().language
  const safeData: MOMGenerationPromptData = {
    ...(truncated.truncated ? { ...data, transcript: truncated.text } : data),
    languageMode,
  }

  const model = useSettingsStore.getState().geminiModel || FALLBACK_GEMINI_MODEL

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?key=${geminiApiKey}&alt=sse`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildMOMGenerationPrompt(safeData) }] }],
        generationConfig: {
          temperature: 0.05,
          maxOutputTokens: 8192,
          responseMimeType: 'application/json',
          responseSchema: MOM_JSON_SCHEMA,
        },
      }),
    }
  )

  if (response.status === 429) throw new Error('Gemini rate limit reached. Wait a moment or switch to a different model in Settings → AI.')
  if (!response.ok) throw new Error(`Gemini request failed: ${response.status} (model: ${model})`)

  // Fallback: older WebView2 versions may not expose response.body as ReadableStream.
  if (!response.body) return generateFinalMOM(data, geminiApiKey)

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let sseBuffer = ''
  let accumulatedJson = ''

  onProgress('Generating MOM...')

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      sseBuffer += decoder.decode(value, { stream: true })
      const lines = sseBuffer.split('\n')
      sseBuffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const payload = line.slice(6).trim()
        if (!payload) continue
        try {
          const event = JSON.parse(payload)
          const chunk: string = event?.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
          if (chunk) {
            accumulatedJson += chunk
            onProgress(detectStreamProgress(accumulatedJson))
          }
        } catch { /* malformed SSE chunk — skip */ }
      }
    }
  } finally {
    reader.releaseLock()
  }

  try {
    return normalizeGeneratedMOM(JSON.parse(accumulatedJson))
  } catch {
    return normalizeGeneratedMOM(parseJson(accumulatedJson))
  }
}

function detectStreamProgress(buffer: string): string {
  if (buffer.includes('"nextMeetingDate"')) return 'Wrapping up...'
  if (buffer.includes('"actionItemsClient"')) return 'Assigning client action items...'
  if (buffer.includes('"actionItemsVendor"')) return 'Assigning vendor action items...'
  if (buffer.includes('"decisions"')) return 'Capturing decisions...'
  if (buffer.includes('"pointsDiscussed"')) return 'Writing discussion points...'
  if (buffer.includes('"agenda"')) return 'Organising agenda...'
  if (buffer.includes('"attendees"')) return 'Processing attendees...'
  if (buffer.includes('"meetingTitle"')) return 'Building MOM structure...'
  return 'Generating MOM...'
}

export async function generatePreMeetingBrief(input: string, geminiApiKey: string) {
  if (!input.trim()) return ''
  return callGemini(geminiApiKey, buildPreMeetingBriefPrompt(input), 0.2, 3072)
}

async function callGemini(geminiApiKey: string, prompt: string, temperature: number, maxOutputTokens: number) {
  if (!geminiApiKey.trim()) throw new Error('Gemini API key is missing.')

  const model = useSettingsStore.getState().geminiModel || FALLBACK_GEMINI_MODEL

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens },
      }),
    }
  )

  if (response.status === 429) throw new Error('Gemini rate limit reached. Wait a moment or switch to a different model in Settings → AI.')
  if (!response.ok) throw new Error(`Gemini request failed: ${response.status} (model: ${model})`)
  const data = await response.json()
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
}

function parseJson(text: string) {
  const clean = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const jsonBlock = clean.match(/\{[\s\S]*\}/)?.[0]
  if (!jsonBlock) throw new Error('Gemini did not return gap JSON.')
  return JSON.parse(jsonBlock)
}

function normalizeGapAnalysis(value: any): GapAnalysis {
  return {
    meetingTitle: nullableString(value?.meetingTitle),
    meetingDate: nullableString(value?.meetingDate),
    meetingTime: nullableString(value?.meetingTime),
    mode: nullableString(value?.mode),
    meetingRecording: nullableString(value?.meetingRecording),
    attendees: normalizeAttendees(value?.attendees),
    agenda: normalizeList(value?.agenda),
    missingFields: normalizeList(value?.missingFields),
    confidence: {
      pointsDiscussed: normalizeConfidence(value?.confidence?.pointsDiscussed),
      decisions: normalizeConfidence(value?.confidence?.decisions),
      actionItems: normalizeConfidence(value?.confidence?.actionItems),
    },
    extractedPoints: normalizeList(value?.extractedPoints),
    extractedDecisions: normalizeList(value?.extractedDecisions),
    extractedActionItems: normalizeList(value?.extractedActionItems),
  }
}

function normalizeGeneratedMOM(value: any): GeneratedMOM {
  return {
    meetingTitle: stringValue(value?.meetingTitle),
    meetingDate: stringValue(value?.meetingDate),
    meetingTime: stringValue(value?.meetingTime),
    mode: stringValue(value?.mode),
    meetingRecording: stringValue(value?.meetingRecording),
    attendees: normalizeAttendees(value?.attendees),
    agenda: normalizeList(value?.agenda),
    pointsDiscussed: Array.isArray(value?.pointsDiscussed)
      ? value.pointsDiscussed.map((point: any) => {
        const rawDiscussion = stringValue(point?.discussion)
        const rawOutcome = stringValue(point?.outcome)
        // Gemini sometimes embeds "Outcome: ..." in the discussion field — extract it
        const outcomeInDiscussion = rawDiscussion.match(/\bOutcome:\s*(.+)$/is)
        const cleanDiscussion = outcomeInDiscussion
          ? rawDiscussion.slice(0, outcomeInDiscussion.index).trim()
          : rawDiscussion
        const outcome = rawOutcome || (outcomeInDiscussion ? outcomeInDiscussion[1].trim() : '')
        return { topic: stringValue(point?.topic), discussion: cleanDiscussion, outcome }
      }).filter((point: any) => point.topic || point.discussion || point.outcome)
      : [],
    decisions: Array.isArray(value?.decisions)
      ? value.decisions.map((decision: any) => ({
        decision: stringValue(decision?.decision),
        owner: stringValue(decision?.owner),
        reason: stringValue(decision?.reason),
      })).filter((decision: any) => decision.decision)
      : [],
    actionItemsVendor: normalizeActionItems(value?.actionItemsVendor),
    actionItemsClient: normalizeActionItems(value?.actionItemsClient),
    nextMeetingDate: nullableString(value?.nextMeetingDate),
  }
}

function nullableString(value: unknown) {
  const text = typeof value === 'string' ? value.trim() : ''
  return (text && text.toLowerCase() !== 'null') ? text : null
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeList(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.map(item => String(item).trim()).filter(Boolean)
}

function normalizeAttendees(value: unknown) {
  if (!Array.isArray(value)) return []
  return value
    .map((item: any) => ({
      name: typeof item?.name === 'string' ? item.name.trim() : '',
      role: typeof item?.role === 'string' ? item.role.trim() : '',
    }))
    .filter(item => item.name)
}

function normalizeConfidence(value: unknown) {
  const numberValue = Number(value)
  if (!Number.isFinite(numberValue)) return 0
  return Math.min(1, Math.max(0, numberValue))
}

function normalizeActionItems(value: unknown): MOMActionItem[] {
  if (!Array.isArray(value)) return []
  return value.map((item: any, index) => ({
    serial: Number.isFinite(Number(item?.serial)) ? Number(item.serial) : index + 1,
    task: stringValue(item?.task),
    owner: stringValue(item?.owner),
    priority: normalizePriority(item?.priority),
  })).filter(item => item.task)
}

function normalizePriority(value: unknown): MOMActionItem['priority'] {
  const text = stringValue(value).toLowerCase()
  if (text === 'high') return 'High'
  if (text === 'low') return 'Low'
  return 'Medium'
}
