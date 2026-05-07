import { useRef, useCallback } from 'react'
import { useTranscriptStore } from '../store/transcriptStore'

interface RepairOptions {
  geminiApiKey: string
  domainContext: string
  domainTerms: string[]
  speakerNames: string[]
}

export function useGeminiRepair() {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const { getLastNSeconds, updateSegment } = useTranscriptStore.getState()

  const repairChunk = useCallback(async (options: RepairOptions) => {
    const segments = getLastNSeconds(90)
    if (segments.length < 3) return   // not enough to repair

    // Format as labeled text block
    const rawText = segments
      .map(s => `[${s.speakerName}]: ${s.text}`)
      .join('\n')

    const prompt = `You are an expert transcript corrector for Indian business meetings.

Meeting participants: ${options.speakerNames.join(', ')}
Domain context: ${options.domainContext}
Domain terms to preserve exactly: ${options.domainTerms.join(', ')}

Raw transcript chunk (last 90 seconds):
${rawText}

Instructions:
1. Fix misheard Indian names using the participant list above as reference
2. Fix domain jargon errors (e.g. "effort sd" → "FSD" if FSD is a domain term)
3. Convert Hinglish to clean professional English where meaning is clear
4. Fix obvious ASR errors — repeated words, garbled syllables
5. Correct speaker label ONLY if transcript has a self-introduction ("I'm David" etc.)
6. Do NOT change meaning, add content, or summarize
7. CRITICAL: Return EXACTLY ${segments.length} lines, one per input line, same format:
[SpeakerName]: corrected text`

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${options.geminiApiKey}`,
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
      const lines = corrected.split('\n').filter((l: string) => l.trim())

      // SAFETY: only apply if line count matches
      if (lines.length !== segments.length) {
        console.warn(`MOM AI Repair: line count mismatch (${lines.length} vs ${segments.length}), skipping`)
        return
      }

      lines.forEach((line: string, idx: number) => {
        const match = line.match(/^\[.+?\]:\s*(.+)$/)
        if (match) {
          const repairedText = match[1].trim()
          if (repairedText !== segments[idx].text) {
            updateSegment(segments[idx].id, { text: repairedText, isRepaired: true })
          }
        }
      })

    } catch (err) {
      // Repair is best-effort — never crash transcript on repair failure
      console.error('MOM AI Gemini repair failed:', err)
    }
  }, [getLastNSeconds, updateSegment])

  const startRepairLoop = useCallback((options: RepairOptions) => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    intervalRef.current = setInterval(() => repairChunk(options), 90_000)
  }, [repairChunk])

  const stopRepairLoop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
  }, [])

  return { startRepairLoop, stopRepairLoop }
}
