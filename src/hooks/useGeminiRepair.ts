import { useCallback, useRef } from 'react'
import { useTranscriptStore } from '../store/transcriptStore'
import { useSettingsStore } from '../store/settingsStore'

const FALLBACK_MODEL = 'gemini-2.0-flash'
const MIN_NEW_SEGMENTS_FOR_REPAIR = 5

interface RepairOptions {
  geminiApiKey: string
  domainContext: string
  domainTerms: string[]
  speakerNames: string[]
}

export function useGeminiRepair() {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const lastProcessedSegmentCount = useRef(0)
  const { getLastNSeconds, updateSegment, setRepairStatus } = useTranscriptStore.getState()

  const repairChunk = useCallback(async (options: RepairOptions) => {
    const segments = getLastNSeconds(90)
    if (segments.length < 3) return

    if (segments.length - lastProcessedSegmentCount.current < MIN_NEW_SEGMENTS_FOR_REPAIR) {
      return
    }

    const hasLowConfidence = segments.some(s => s.lowConfidence === true)
    if (!hasLowConfidence) {
      setRepairStatus('idle')
      return
    }

    const rawText = segments
      .map(s => `[${s.speakerName}]: ${s.text}`)
      .join('\n')

    const model = useSettingsStore.getState().geminiModel || FALLBACK_MODEL

    const prompt = `You are an expert transcript corrector for Indian business meetings.

Meeting participants: ${options.speakerNames.join(', ')}
Domain context: ${options.domainContext}
Domain terms to preserve exactly: ${options.domainTerms.join(', ')}

Raw transcript chunk (last 90 seconds):
${rawText}

Instructions:
1. Fix misheard Indian names using the participant list above as reference
2. Fix domain jargon errors, for example "effort sd" to "FSD" if FSD is a domain term
3. Convert Hinglish to clean professional English where meaning is clear
4. Fix obvious ASR errors: repeated words, garbled syllables
5. Correct speaker label ONLY if transcript has a self-introduction ("I'm David" etc.)
6. Do NOT change meaning, add content, or summarize
7. CRITICAL: Return EXACTLY ${segments.length} lines, one per input line, same format:
[SpeakerName]: corrected text`

    try {
      setRepairStatus('repairing')
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${options.geminiApiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 2048 }
          })
        }
      )

      const data = await response.json()
      const corrected = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
      const lines = corrected.split('\n').filter((line: string) => line.trim())

      if (lines.length !== segments.length) {
        setRepairStatus('idle')
        return
      }

      let changeCount = 0
      lines.forEach((line: string, idx: number) => {
        const match = line.match(/^\[.+?\]:\s*(.+)$/)
        if (!match) return

        const repairedText = match[1].trim()
        if (repairedText !== segments[idx].text) {
          changeCount += 1
          updateSegment(segments[idx].id, { text: repairedText, isRepaired: true, lowConfidence: false })
        } else if (segments[idx].lowConfidence) {
          updateSegment(segments[idx].id, { lowConfidence: false })
        }
      })

      lastProcessedSegmentCount.current = useTranscriptStore.getState().segments.length
      setRepairStatus(changeCount === 0 ? 'allClear' : 'idle')
    } catch (err) {
      console.error('MOM AI Gemini repair failed:', err)
      setRepairStatus('idle')
    }
  }, [getLastNSeconds, setRepairStatus, updateSegment])

  const startRepairLoop = useCallback((options: RepairOptions) => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    lastProcessedSegmentCount.current = useTranscriptStore.getState().segments.length
    intervalRef.current = setInterval(() => repairChunk(options), 90_000)
  }, [repairChunk])

  const stopRepairLoop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    setRepairStatus('idle')
  }, [setRepairStatus])

  return { startRepairLoop, stopRepairLoop }
}
