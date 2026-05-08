import { MOM_PROMPTS } from './momPrompts'
import type { GapAnalysis, GapQuestion } from '../store/momStore'
import { buildMOMGenerationPrompt, buildPreMeetingBriefPrompt, type MOMGenerationPromptData } from './momPrompts'
import type { GeneratedMOM, MOMActionItem } from './momFormatter'

const GEMINI_MODEL = 'gemini-3-flash-preview'

interface MOMContext {
  geminiApiKey: string
  attendees: Array<{ name: string; role: string }>
  domainTerms: string[]
  domainContext: string
}

export async function repairTranscriptForMOM(transcript: string, context: MOMContext) {
  const prompt = MOM_PROMPTS.transcriptRepair({
    transcript,
    attendees: context.attendees,
    domainTerms: context.domainTerms,
    domainContext: context.domainContext,
  })
  const repaired = await callGemini(context.geminiApiKey, prompt, 0.05, 8192)
  return repaired.trim() || transcript
}

export async function detectMOMGaps(repairedTranscript: string, geminiApiKey: string): Promise<GapAnalysis> {
  const text = await callGemini(geminiApiKey, MOM_PROMPTS.gapDetection(repairedTranscript), 0.1, 4096)
  return normalizeGapAnalysis(parseJson(text))
}

export async function lookupGapFieldInTranscript(transcript: string, question: GapQuestion, geminiApiKey: string) {
  const text = await callGemini(geminiApiKey, MOM_PROMPTS.fieldLookup(transcript, question.field, question.question), 0.05, 512)
  const parsed = parseJson(text)
  const found = Boolean(parsed?.found)
  const value = typeof parsed?.value === 'string' ? parsed.value.trim() : ''
  return found && value ? value : ''
}

export async function generateFinalMOM(data: MOMGenerationPromptData, geminiApiKey: string): Promise<GeneratedMOM> {
  const text = await callGemini(geminiApiKey, buildMOMGenerationPrompt(data), 0.05, 8192)
  return normalizeGeneratedMOM(parseJson(text))
}

export async function generatePreMeetingBrief(input: string, geminiApiKey: string) {
  if (!input.trim()) return ''
  return callGemini(geminiApiKey, buildPreMeetingBriefPrompt(input), 0.2, 3072)
}

async function callGemini(geminiApiKey: string, prompt: string, temperature: number, maxOutputTokens: number) {
  if (!geminiApiKey.trim()) throw new Error('Gemini API key is missing.')

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${geminiApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens },
      }),
    }
  )

  if (!response.ok) throw new Error(`Gemini request failed: ${response.status}`)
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
      ? value.pointsDiscussed.map((point: any) => ({
        topic: stringValue(point?.topic),
        discussion: stringValue(point?.discussion),
        outcome: stringValue(point?.outcome),
      })).filter((point: any) => point.topic || point.discussion || point.outcome)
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
  return text || null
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
