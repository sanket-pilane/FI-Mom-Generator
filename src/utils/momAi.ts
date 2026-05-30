import { MOM_PROMPTS } from './momPrompts'
import type { GapAnalysis, GapQuestion } from '../store/momStore'
import { buildMOMGenerationSystemPrompt, buildMOMGenerationUserPrompt, buildPreMeetingBriefPrompt, type MOMGenerationPromptData } from './momPrompts'
import type { GeneratedMOM, MOMActionItem } from './momFormatter'
import { useSettingsStore } from '../store/settingsStore'
import { callLLM, streamLLM, isLLMConfigured } from './llmClient'
import { stripTranscriptForLLM } from './transcriptFormatter'

const MAX_TRANSCRIPT_CHARS = 200_000
const REPAIR_CHUNK_CHARS = 22_000
const REPAIR_MIN_OUTPUT_RATIO = 0.3


interface MOMContext {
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

function splitTranscriptIntoChunks(transcript: string, maxChars: number): string[] {
  if (transcript.length <= maxChars) return [transcript]

  const lines = transcript.split('\n')
  const chunks: string[] = []
  let buf = ''

  for (const line of lines) {
    if (buf.length + line.length + 1 > maxChars && buf.length > 0) {
      chunks.push(buf)
      buf = ''
    }
    buf += (buf ? '\n' : '') + line
  }
  if (buf) chunks.push(buf)
  return chunks
}

async function repairChunk(chunk: string, context: MOMContext, languageMode: string): Promise<string> {
  const prompt = MOM_PROMPTS.transcriptRepair({
    transcript: chunk,
    attendees: context.attendees,
    domainTerms: context.domainTerms,
    domainContext: context.domainContext,
    languageMode,
  })
  const { geminiRepairModel, groqRepairModel, llmProvider } = useSettingsStore.getState()
  const repairModel = llmProvider === 'groq' ? groqRepairModel : geminiRepairModel
  try {
    const repaired = (await callLLM(prompt, { temperature: 0.05, maxOutputTokens: 8192, modelOverride: repairModel || undefined })).trim()
    if (!repaired) return chunk
    if (repaired.length < chunk.length * REPAIR_MIN_OUTPUT_RATIO) {
      console.warn(`[repair] output shrunk ${chunk.length} → ${repaired.length}, using original chunk`)
      return chunk
    }
    return repaired
  } catch (err) {
    console.warn('[repair] chunk repair failed, using original:', err)
    return chunk
  }
}

export async function repairTranscriptForMOM(
  transcript: string,
  context: MOMContext,
  onProgress?: (message: string) => void,
) {
  const { text } = truncateTranscriptIfNeeded(stripTranscriptForLLM(transcript))
  const languageMode = useSettingsStore.getState().language
  const chunks = splitTranscriptIntoChunks(text, REPAIR_CHUNK_CHARS)

  if (chunks.length === 1) {
    onProgress?.('Repairing transcript...')
    return repairChunk(chunks[0], context, languageMode)
  }

  let done = 0
  const total = chunks.length
  onProgress?.(`Repairing transcript (0/${total} chunks)...`)

  const repaired = await Promise.all(
    chunks.map(async chunk => {
      const result = await repairChunk(chunk, context, languageMode)
      done++
      onProgress?.(`Repairing transcript (${done}/${total} chunks)...`)
      return result
    }),
  )
  return repaired.join('\n')
}

export async function detectMOMGaps(repairedTranscript: string, _geminiApiKey: string): Promise<GapAnalysis> {
  const { text } = truncateTranscriptIfNeeded(stripTranscriptForLLM(repairedTranscript))
  const raw = await callLLM(MOM_PROMPTS.gapDetection(text), { temperature: 0.1, maxOutputTokens: 8192 })
  try {
    return normalizeGapAnalysis(parseJson(raw))
  } catch {
    return normalizeGapAnalysis({})
  }
}

export async function lookupGapFieldInTranscript(transcript: string, question: GapQuestion, _geminiApiKey: string) {
  const { text } = truncateTranscriptIfNeeded(transcript)
  return lookupFieldInText(text, question)
}

export async function batchLookupGapFields(
  transcript: string,
  questions: GapQuestion[],
  _geminiApiKey: string,
): Promise<Record<string, string>> {
  if (!questions.length) return {}
  const { text } = truncateTranscriptIfNeeded(transcript)
  const results = await Promise.allSettled(
    questions.map(q => lookupFieldInText(text, q).then(v => ({ id: q.id, value: v })))
  )
  const resolved: Record<string, string> = {}
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value.value) {
      resolved[result.value.id] = result.value.value
    }
  }
  return resolved
}

async function lookupFieldInText(text: string, question: GapQuestion): Promise<string> {
  const raw = await callLLM(MOM_PROMPTS.fieldLookup(text, question.field, question.question), { temperature: 0.05, maxOutputTokens: 512 })
  try {
    const parsed = parseJson(raw)
    const found = Boolean(parsed?.found)
    const value = typeof parsed?.value === 'string' ? parsed.value.trim() : ''
    return found && value ? value : ''
  } catch {
    return ''
  }
}

export async function generateFinalMOM(data: MOMGenerationPromptData, _geminiApiKey: string): Promise<GeneratedMOM> {
  if (!isLLMConfigured()) throw new Error('No LLM provider configured. Add an API key in Settings → AI.')

  const truncated = truncateTranscriptIfNeeded(stripTranscriptForLLM(data.transcript ?? ''))
  const languageMode = useSettingsStore.getState().language
  const safeData: MOMGenerationPromptData = {
    ...(truncated.truncated ? { ...data, transcript: truncated.text } : data),
    languageMode,
  }

  const raw = await callLLM(buildMOMGenerationUserPrompt(safeData), {
    temperature: 0.05,
    maxOutputTokens: 8192,
    jsonMode: true,
    systemInstruction: buildMOMGenerationSystemPrompt(safeData),
  })

  try {
    return normalizeGeneratedMOM(JSON.parse(raw))
  } catch {
    try {
      return normalizeGeneratedMOM(parseJson(raw))
    } catch (parseErr) {
      throw new Error(`MOM generation failed: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`)
    }
  }
}

export async function streamGenerateMOM(
  data: MOMGenerationPromptData,
  _geminiApiKey: string,
  onProgress: (message: string) => void,
): Promise<GeneratedMOM> {
  if (!isLLMConfigured()) throw new Error('No LLM provider configured. Add an API key in Settings → AI.')

  const truncated = truncateTranscriptIfNeeded(stripTranscriptForLLM(data.transcript ?? ''))
  const languageMode = useSettingsStore.getState().language
  const safeData: MOMGenerationPromptData = {
    ...(truncated.truncated ? { ...data, transcript: truncated.text } : data),
    languageMode,
  }

  let progressBuffer = ''
  onProgress('Generating MOM...')

  const raw = await streamLLM(
    buildMOMGenerationUserPrompt(safeData),
    {
      temperature: 0.05,
      maxOutputTokens: 8192,
      jsonMode: true,
      systemInstruction: buildMOMGenerationSystemPrompt(safeData),
    },
    (chunk) => {
      progressBuffer += chunk
      onProgress(detectStreamProgress(progressBuffer))
    },
  )

  try {
    return normalizeGeneratedMOM(JSON.parse(raw))
  } catch {
    try {
      return normalizeGeneratedMOM(parseJson(raw))
    } catch (parseErr) {
      throw new Error(`MOM generation failed: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`)
    }
  }
}

function detectStreamProgress(buffer: string): string {
  if (buffer.includes('"clarification_questions"')) return 'Wrapping up...'
  if (buffer.includes('"low_confidence_items"')) return 'Reviewing confidence...'
  if (buffer.includes('"next_meeting"')) return 'Finalising next steps...'
  if (buffer.includes('"risks_and_concerns"')) return 'Identifying risks...'
  if (buffer.includes('"action_items"')) return 'Assigning action items...'
  if (buffer.includes('"decisions"')) return 'Capturing decisions...'
  if (buffer.includes('"key_discussions"')) return 'Writing discussion points...'
  if (buffer.includes('"agenda_items"')) return 'Organising agenda...'
  if (buffer.includes('"executive_summary"')) return 'Writing executive summary...'
  if (buffer.includes('"metadata"')) return 'Building MOM structure...'
  return 'Generating MOM...'
}

export async function generatePreMeetingBrief(input: string, _geminiApiKey: string) {
  if (!input.trim()) return ''
  return callLLM(buildPreMeetingBriefPrompt(input), { temperature: 0.2, maxOutputTokens: 3072 })
}

function parseJson(text: string) {
  if (!text?.trim()) throw new Error('LLM returned an empty response. Try again.')

  const clean = text.trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim()

  // Strategy 1: direct parse
  try { return JSON.parse(clean) } catch { /* continue */ }

  // Strategy 2: extract outermost {...}
  const objStart = clean.indexOf('{')
  const objEnd = clean.lastIndexOf('}')
  if (objStart !== -1 && objEnd > objStart) {
    const slice = clean.slice(objStart, objEnd + 1)
    try { return JSON.parse(slice) } catch { /* continue */ }

    // Strategy 3: truncated JSON — LLM hit token limit mid-object; close all open braces/arrays
    try { return JSON.parse(repairTruncatedJson(slice)) } catch { /* continue */ }
  }

  throw new Error('LLM did not return valid JSON. Try again or switch to a different model in Settings → AI.')
}

function repairTruncatedJson(partial: string): string {
  // Count unclosed brackets/braces and close them
  const stack: string[] = []
  let inString = false
  let escape = false

  for (const char of partial) {
    if (escape) { escape = false; continue }
    if (char === '\\' && inString) { escape = true; continue }
    if (char === '"') { inString = !inString; continue }
    if (inString) continue
    if (char === '{') stack.push('}')
    else if (char === '[') stack.push(']')
    else if (char === '}' || char === ']') stack.pop()
  }

  // Remove trailing comma before closing
  let repaired = partial.trimEnd().replace(/,\s*$/, '')
  for (let i = stack.length - 1; i >= 0; i--) repaired += stack[i]
  return repaired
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
    contextQuestions: Array.isArray(value?.contextQuestions)
      ? value.contextQuestions.map((q: any) => ({
          id: stringValue(q?.id),
          field: stringValue(q?.field) || 'context',
          question: stringValue(q?.question),
          quickReplies: normalizeList(q?.quickReplies),
          allowSkip: q?.allowSkip !== false,
        })).filter((q: any) => q.question)
      : [],
  }
}

function normalizeGeneratedMOM(value: any): GeneratedMOM {
  // Backward compat: old schema had flat fields (meetingTitle, pointsDiscussed, etc.)
  if (!value?.metadata && (value?.meetingTitle !== undefined || value?.pointsDiscussed !== undefined)) {
    return convertOldMOM(value)
  }

  const m = value?.metadata || {}
  return {
    metadata: {
      title: stringValue(m?.title),
      meeting_type: stringValue(m?.meeting_type),
      date: stringValue(m?.date),
      date_time: stringValue(m?.date_time),
      mode: stringValue(m?.mode),
      meeting_recording: stringValue(m?.meeting_recording),
      duration: stringValue(m?.duration),
      facilitator: stringValue(m?.facilitator),
      attendees: normalizeAttendees(m?.attendees),
    },
    executive_summary: stringValue(value?.executive_summary),
    agenda_items: normalizeList(value?.agenda_items),
    key_discussions: Array.isArray(value?.key_discussions)
      ? value.key_discussions.map((d: any) => ({
          topic: stringValue(d?.topic),
          summary: stringValue(d?.summary),
          outcome: stringValue(d?.outcome),
        })).filter((d: any) => d.topic || d.summary)
      : [],
    decisions: Array.isArray(value?.decisions)
      ? value.decisions.map((d: any) => ({
          decision: stringValue(d?.decision),
          decided_by: stringValue(d?.decided_by),
          rationale: stringValue(d?.rationale),
        })).filter((d: any) => d.decision)
      : [],
    action_items: normalizeActionItems(value?.action_items),
    risks_and_concerns: Array.isArray(value?.risks_and_concerns)
      ? value.risks_and_concerns.map((r: any) => ({
          risk: stringValue(r?.risk),
          raised_by: stringValue(r?.raised_by),
          impact: stringValue(r?.impact),
        })).filter((r: any) => r.risk)
      : [],
    next_steps: stringValue(value?.next_steps),
    next_meeting: nullableString(value?.next_meeting),
    low_confidence_items: Array.isArray(value?.low_confidence_items)
      ? value.low_confidence_items.map((item: any) => ({
          topic: stringValue(item?.topic),
          note: stringValue(item?.note),
        })).filter((item: any) => item.topic)
      : [],
    clarification_questions: Array.isArray(value?.clarification_questions)
      ? value.clarification_questions.map((q: any) => ({
          question: stringValue(q?.question),
          context: stringValue(q?.context),
        })).filter((q: any) => q.question)
      : [],
    requirements_captured: Array.isArray(value?.requirements_captured)
      ? value.requirements_captured.map((req: any) => ({
          id: stringValue(req?.id) || crypto.randomUUID(),
          requirement: stringValue(req?.requirement),
          priority: normalizePriority(req?.priority),
        })).filter((req: any) => req.requirement)
      : [],
  }
}

function convertOldMOM(value: any): GeneratedMOM {
  const vendorItems = normalizeOldGroupedItems(value?.actionItemsVendor, 'Vendor/Dev Team')
  const clientItems = normalizeOldGroupedItems(value?.actionItemsClient, 'Client')
  const allActions = [...vendorItems, ...clientItems].map((item, i) => ({ ...item, serial: i + 1 }))

  return {
    metadata: {
      title: stringValue(value?.meetingTitle),
      meeting_type: '',
      date: stringValue(value?.meetingDate),
      date_time: stringValue(value?.meetingTime),
      mode: stringValue(value?.mode),
      meeting_recording: stringValue(value?.meetingRecording),
      duration: '',
      facilitator: '',
      attendees: normalizeAttendees(value?.attendees),
    },
    executive_summary: '',
    agenda_items: normalizeList(value?.agenda),
    key_discussions: Array.isArray(value?.pointsDiscussed)
      ? value.pointsDiscussed.map((p: any) => ({
          topic: stringValue(p?.topic),
          summary: stringValue(p?.discussion),
          outcome: stringValue(p?.outcome),
        })).filter((d: any) => d.topic || d.summary)
      : [],
    decisions: Array.isArray(value?.decisions)
      ? value.decisions.map((d: any) => ({
          decision: stringValue(d?.decision),
          decided_by: stringValue(d?.owner),
          rationale: stringValue(d?.reason),
        })).filter((d: any) => d.decision)
      : [],
    action_items: allActions,
    risks_and_concerns: [],
    next_steps: '',
    next_meeting: nullableString(value?.nextMeetingDate),
    low_confidence_items: [],
    clarification_questions: [],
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
    group: stringValue(item?.group) || 'General',
    priority: normalizePriority(item?.priority),
    due_date: stringValue(item?.due_date),
  })).filter(item => item.task)
}

function normalizeOldGroupedItems(value: unknown, group: string): MOMActionItem[] {
  if (!Array.isArray(value)) return []
  return value.map((item: any, index) => ({
    serial: Number.isFinite(Number(item?.serial)) ? Number(item.serial) : index + 1,
    task: stringValue(item?.task),
    owner: stringValue(item?.owner),
    group,
    priority: normalizePriority(item?.priority),
    due_date: '',
  })).filter(item => item.task)
}

function normalizePriority(value: unknown): MOMActionItem['priority'] {
  const text = stringValue(value).toLowerCase()
  if (text === 'high') return 'High'
  if (text === 'low') return 'Low'
  return 'Medium'
}
