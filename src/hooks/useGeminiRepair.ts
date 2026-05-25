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
  const rawText = segments.map(s => `[${s.speakerName}]: ${s.text}`).join('\n')

  return `You are an expert transcript corrector for Indian business meetings.

Meeting participants: ${options.speakerNames.join(', ')}
Domain context: ${options.domainContext}
Domain terms to preserve exactly: ${options.domainTerms.join(', ')}
${isHinglish ? 'Language mode: Hinglish — speakers switch between Hindi and English mid-sentence. Final transcript must be in English.' : ''}

Raw transcript chunk:
${rawText}

Instructions:
1. Fix misheard Indian names using the participant list above as reference
2. Fix domain jargon errors, for example "effort sd" to "FSD" if FSD is a domain term
3. ${isHinglish
      ? 'Translate ALL Hindi text (Devanagari script or Latin script) into professional English. Preserve Hindi proper nouns, person names, and untranslatable business terms exactly as spoken.'
      : 'Convert Hinglish to clean professional English where meaning is clear'}
4. Fix obvious ASR errors: repeated words, garbled syllables
5. Correct speaker label ONLY if transcript has a self-introduction ("I\'m David" etc.)
6. Do NOT change meaning, add content, or summarize
7. CRITICAL: Return EXACTLY ${segments.length} lines, one per input line, same format:
[SpeakerName]: corrected text`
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
  let corrected: string
  try {
    corrected = await callLLM(prompt, { temperature: 0.1, maxOutputTokens, modelOverride: repairModel || undefined })
  } catch {
    return 0
  }

  const lines = corrected.split('\n').filter((line: string) => line.trim())

  const linesToApply = Math.min(lines.length, segments.length)
  let changeCount = 0
  for (let idx = 0; idx < linesToApply; idx++) {
    const match = lines[idx].match(/^\[(.+?)\]:\s*(.+)$/)
    if (!match) continue
    const speakerName = match[1].trim()
    const repairedText = match[2].trim()

    const nameChanged = speakerName !== segments[idx].speakerName
    const textChanged = repairedText !== segments[idx].text

    if (nameChanged || textChanged) {
      changeCount += 1
      const patch: Partial<TranscriptSegment> = { isRepaired: true, lowConfidence: false }
      if (textChanged) {
        patch.text = repairedText
      }
      if (nameChanged) {
        const { speakerId } = segments[idx]
        speakerMapper.assignName(speakerId, speakerName)
        patch.speakerName = speakerName
        patch.speakerColor = speakerMapper.getSpeakerColor(speakerId)
      }
      updateSegment(segments[idx].id, patch)
    } else if (segments[idx].lowConfidence) {
      updateSegment(segments[idx].id, { lowConfidence: false })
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
