import { useEffect, useRef, useState } from 'react'
import { useTranscriptStore } from '../store/transcriptStore'
import { callLLM, isLLMConfigured } from '../utils/llmClient'
import { toast } from 'sonner'

export function useLiveInsights(isRecording: boolean) {
  const lastRunRef = useRef(Date.now())
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  
  const triggerInsight = async (manual = false) => {
    if (!isLLMConfigured()) {
      if (manual) toast.error('AI is not configured. Please add an API key in Settings.')
      return
    }

    const { segments, addInsight } = useTranscriptStore.getState()
    
    // Get recent transcript to analyze
    const recentSegments = segments.slice(-60)
    if (recentSegments.length < (manual ? 1 : 5)) {
      if (manual) toast.error('Not enough transcript data to analyze yet.')
      return
    }

    setIsAnalyzing(true)

    const transcriptText = recentSegments.map(s => `${s.speakerName}: ${s.text}`).join('\n')
    
    const prompt = `You are an AI meeting assistant. Analyze the recent transcript of a live meeting.
Your task is to identify HIGHLY CRITICAL insights that the user needs to act on immediately.
Only return an insight if it meets one of these criteria:
1. "task": An explicit intent to schedule a meeting or create an actionable task (e.g. "let's schedule a sync for tonight", "I will send the report").
2. "clarification": A major ambiguity where the user MUST ask a clarifying question immediately to avoid a mistake (e.g. a deadline was mentioned but the year/month is completely ambiguous, or a critical requirement is contradictory).

DO NOT return generic suggestions. If nothing is highly critical, return an empty array.

Return ONLY a JSON array of objects with:
- 'type' ("task" or "clarification")
- 'text' (a short, direct suggestion like "Ask for the exact deadline" or "Schedule a sync for tonight")
- 'dueDate' (optional, if a task mentions a specific date or time, estimate it as an ISO 8601 string like "2026-05-13T18:00:00.000Z")

Transcript:
${transcriptText}`

    try {
      const response = await callLLM(prompt, {
        temperature: 0.1,
        maxOutputTokens: 200,
      })

      let cleanResponse = response.replace(/^```json\n?/m, '').replace(/```\n?$/m, '').trim()
      
      // Ensure we only parse the array portion in case the LLM included conversational text
      const arrayMatch = cleanResponse.match(/\[[\s\S]*\]/)
      if (arrayMatch) {
        cleanResponse = arrayMatch[0]
      } else if (!cleanResponse.startsWith('[')) {
        cleanResponse = '[]' // Fallback to empty array if no array is found
      }

      let data: any = []
      try {
        data = JSON.parse(cleanResponse)
      } catch (parseErr) {
        console.warn('Live Insights JSON Parse Warning. Clean response was:', cleanResponse)
      }
      const insights = Array.isArray(data) ? data : []
      
      let found = false
      insights.forEach((insight: any) => {
        if (insight && (insight.type === 'task' || insight.type === 'clarification') && typeof insight.text === 'string') {
           found = true
           addInsight({
             id: crypto.randomUUID(),
             timestamp: Date.now(),
             type: insight.type as 'task' | 'clarification',
             text: insight.text,
             dueDate: insight.dueDate || undefined
           })
        }
      })
      if (manual) {
        if (found) toast.success('Insight detected!')
        else toast.info('No critical insights detected in recent transcript.')
      }
    } catch (err) {
      console.error('Live Insights Engine Error:', err)
      if (manual) toast.error('Failed to generate insights.')
    } finally {
      setIsAnalyzing(false)
    }
  }

  useEffect(() => {
    if (!isRecording) return

    const interval = setInterval(() => {
      const now = Date.now()
      // Run roughly every 60 seconds
      if (now - lastRunRef.current < 55000) return 
      lastRunRef.current = now
      
      triggerInsight(false)
    }, 60000) // 60 seconds

    return () => clearInterval(interval)
  }, [isRecording])

  return { triggerInsight, isAnalyzing }
}
