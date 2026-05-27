import { useCallback, useRef } from 'react'
import { useTranscriptStore, type TranscriptSegment } from '../store/transcriptStore'
import { callLLM, isLLMConfigured } from '../utils/llmClient'
import { useSettingsStore } from '../store/settingsStore'
import { speakerMapper } from '../utils/speakerMapper'

const MIN_NEW_SEGMENTS_FOR_REPAIR = 5
const MIN_NEW_SEGMENTS_FOR_REPAIR_HINGLISH = 3
const REPAIR_INTERVAL_MS = 90_000
const REPAIR_INTERVAL_MS_HINGLISH = 30_000
const FINAL_REPAIR_CHUNK_SIZE = 40

interface RepairOptions {
  geminiApiKey: string
  domainContext: string
  domainTerms: string[]
  speakerNames: string[]
  languageMode?: string
}

const DEVANAGARI_RANGE = /[ऀ-ॿ]/
const containsDevanagari = (text: string) => DEVANAGARI_RANGE.test(text)

function buildRepairPrompt(segments: TranscriptSegment[], options: RepairOptions): string {
  const isHinglish = options.languageMode === 'multi'
  const inputJson = segments.map(s => ({
    id: s.id,
    speakerName: s.speakerName,
    text: s.text
  }))

  return `You are an expert transcript corrector for Indian business meetings.

Meeting participants: ${options.speakerNames.join(', ')}
Domain context: ${options.domainContext}
Domain terms to preserve exactly: ${options.domainTerms.join(', ')}
${isHinglish ? 'Language mode: Hinglish — speakers switch between Hindi and English mid-sentence. Final transcript must be in English.' : ''}

You will correct the raw transcript segments provided in JSON format below.

Raw transcript segments JSON:
${JSON.stringify(inputJson, null, 2)}

Instructions:
1. Fix misheard Indian names using the participant list above as reference.
2. Fix domain jargon errors, for example "effort sd" to "FSD" if FSD is a domain term.
3. ${isHinglish
      ? 'Translate ALL Hindi text (Devanagari script or Latin script) into professional English. Preserve Hindi proper nouns, person names, and untranslatable business terms exactly as spoken.'
      : 'Convert Hinglish to clean professional English where meaning is clear.'}
4. Fix obvious ASR errors: repeated words, garbled syllables.
5. Correct speaker label ONLY if transcript has a self-introduction ("I\'m David" etc.).
6. Do NOT change meaning, add content, or summarize.
7. CRITICAL: Return a JSON array matching the exact same length and segment IDs. Each object MUST contain "id", "speakerName", and "text" keys.

Return ONLY the JSON array matching this schema:
[
  { "id": "segment-id", "speakerName": "Name", "text": "Corrected text" }
]`
}

async function processRepairBatch(
  segments: TranscriptSegment[],
  options: RepairOptions,
  maxOutputTokens: number,
  updateSegment: (id: string, patch: Partial<TranscriptSegment>) => void,
): Promise<number> {
  if (segments.length === 0) return 0

  const prompt = buildRepairPrompt(segments, options)

  const { geminiRepairModel, groqRepairModel, llmProvider } = useSettingsStore.getState()
  const repairModel = llmProvider === 'groq' ? groqRepairModel : geminiRepairModel
  let responseText: string
  try {
    responseText = await callLLM(prompt, {
      temperature: 0.1,
      jsonMode: true,
      maxOutputTokens,
      modelOverride: repairModel || undefined
    })
  } catch {
    return 0
  }

  let correctedSegments: Array<{ id: string; speakerName: string; text: string }> = []
  try {
    const jsonBlock = responseText.match(/\[[\s\S]*\]/)?.[0]
    if (jsonBlock) {
      correctedSegments = JSON.parse(jsonBlock)
    } else {
      correctedSegments = JSON.parse(responseText)
    }
  } catch (err) {
    console.error('[FI-MOM] Live repair response was not valid JSON:', err)
    return 0
  }

  let changeCount = 0
  const segmentMap = new Map(segments.map(s => [s.id, s]))

  for (const corrected of correctedSegments) {
    if (!corrected.id) continue
    const original = segmentMap.get(corrected.id)
    if (!original) continue

    const speakerName = (corrected.speakerName || '').trim()
    const repairedText = (corrected.text || '').trim()

    if (!speakerName || !repairedText) continue

    const nameChanged = speakerName !== original.speakerName
    const textChanged = repairedText !== original.text

    if (nameChanged || textChanged) {
      changeCount += 1
      const patch: Partial<TranscriptSegment> = { isRepaired: true, lowConfidence: false }
      if (textChanged) {
        patch.text = repairedText
      }
      if (nameChanged) {
        const { speakerId } = original
        speakerMapper.assignName(speakerId, speakerName)
        patch.speakerName = speakerName
        patch.speakerColor = speakerMapper.getSpeakerColor(speakerId)
      }
      updateSegment(original.id, patch)
    } else if (original.lowConfidence) {
      updateSegment(original.id, { lowConfidence: false })
    }
  }
  return changeCount
}

export function useGeminiRepair() {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const inFlightRef = useRef(false)
  const lastProcessedSegmentCount = useRef(0)
  const { getLastNSeconds, updateSegment, setRepairStatus } = useTranscriptStore.getState()

  const repairChunk = useCallback(async (options: RepairOptions) => {
    if (inFlightRef.current) return
    const isHinglish = options.languageMode === 'multi'
    const minNewSegments = isHinglish ? MIN_NEW_SEGMENTS_FOR_REPAIR_HINGLISH : MIN_NEW_SEGMENTS_FOR_REPAIR

    const totalCount = useTranscriptStore.getState().segments.length
    if (totalCount - lastProcessedSegmentCount.current < minNewSegments) return

    const segments = getLastNSeconds(90)
    if (segments.length < 3) return

    if (!isHinglish) {
      const hasLowConfidence = segments.some(s => s.lowConfidence === true)
      if (!hasLowConfidence) {
        lastProcessedSegmentCount.current = totalCount
        setRepairStatus('idle')
        return
      }
    }

    inFlightRef.current = true
    try {
      setRepairStatus('repairing')
      const changeCount = await processRepairBatch(segments, options, 4096, updateSegment)
      lastProcessedSegmentCount.current = useTranscriptStore.getState().segments.length
      setRepairStatus(changeCount === 0 ? 'allClear' : 'idle')
    } catch (err) {
      console.error('MOM AI Gemini repair failed:', err)
      setRepairStatus('idle')
    } finally {
      inFlightRef.current = false
    }
  }, [getLastNSeconds, setRepairStatus, updateSegment])

  // Final post-stop repair pass — translates anything the live loop didn't get to.
  // Picks up unrepaired segments (English mode) or unrepaired + Devanagari-containing segments (Hinglish mode).
  // Runs sequentially in 40-segment chunks so it scales to long meetings.
  const finalizeRepair = useCallback(async (options: RepairOptions): Promise<{ processed: number; chunks: number }> => {
    if (!isLLMConfigured()) {
      setRepairStatus('idle')
      return { processed: 0, chunks: 0 }
    }

    const allSegments = useTranscriptStore.getState().segments
    if (allSegments.length === 0) {
      setRepairStatus('idle')
      return { processed: 0, chunks: 0 }
    }

    const isHinglish = options.languageMode === 'multi'
    const targetSegments = isHinglish
      ? allSegments.filter(s => !s.isRepaired || containsDevanagari(s.text))
      : allSegments.filter(s => !s.isRepaired)

    if (targetSegments.length === 0) {
      setRepairStatus('allClear')
      return { processed: 0, chunks: 0 }
    }

    setRepairStatus('repairing')
    let chunks = 0
    let processed = 0
    try {
      for (let i = 0; i < targetSegments.length; i += FINAL_REPAIR_CHUNK_SIZE) {
        const chunk = targetSegments.slice(i, i + FINAL_REPAIR_CHUNK_SIZE)
        await processRepairBatch(chunk, options, 8192, updateSegment)
        chunks += 1
        processed += chunk.length
      }
      setRepairStatus('allClear')
    } catch (err) {
      console.error('Final repair pass failed:', err)
      setRepairStatus('idle')
    }
    return { processed, chunks }
  }, [setRepairStatus, updateSegment])

  const startRepairLoop = useCallback((options: RepairOptions) => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    lastProcessedSegmentCount.current = useTranscriptStore.getState().segments.length
    const interval = options.languageMode === 'multi' ? REPAIR_INTERVAL_MS_HINGLISH : REPAIR_INTERVAL_MS
    intervalRef.current = setInterval(() => repairChunk(options), interval)
  }, [repairChunk])

  const stopRepairLoop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    setRepairStatus('idle')
  }, [setRepairStatus])

  return { startRepairLoop, stopRepairLoop, finalizeRepair }
}
