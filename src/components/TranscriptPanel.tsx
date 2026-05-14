import { useEffect, useRef, useState } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { SpeakerBubble } from './SpeakerBubble'
import { useTranscriptStore } from '../store/transcriptStore'
import { useSettingsStore } from '../store/settingsStore'
import { generateRunningMeetingSummary } from '../utils/meetingAi'
import { MarkdownText } from '@/components/ui/MarkdownText'
import { ChevronDown, ChevronUp, FileText, Radio, Sparkles } from 'lucide-react'

export function TranscriptPanel() {
  // Per-field selectors — avoids re-rendering the whole transcript list on every interim update
  // from Deepgram (which fires 5–10×/sec). Critical for Hinglish where each Devanagari render is heavier.
  const segments = useTranscriptStore(s => s.segments)
  const isRecording = useTranscriptStore(s => s.isRecording)
  const runningSummary = useTranscriptStore(s => s.runningSummary)
  const lastSummaryAt = useTranscriptStore(s => s.lastSummaryAt)
  const isSummaryUpdating = useTranscriptStore(s => s.isSummaryUpdating)
  const geminiApiKey = useSettingsStore(s => s.geminiApiKey)
  const bottomRef = useRef<HTMLDivElement>(null)
  const userScrolledRef = useRef(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [now, setNow] = useState(Date.now())

  // Auto-scroll to bottom unless user has scrolled up
  useEffect(() => {
    if (!userScrolledRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [segments])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!isRecording) return

    const updateSummary = async () => {
      const state = useTranscriptStore.getState()
      const lastFiveMinutes = state.getLastNSeconds(300)
      if (lastFiveMinutes.length === 0) return

      state.setSummaryUpdating(true)
      try {
        const summary = await generateRunningMeetingSummary(
          state.runningSummary,
          lastFiveMinutes,
          geminiApiKey
        )
        useTranscriptStore.getState().setRunningSummary(summary)
      } catch (err) {
        console.error('MOM AI running summary failed:', err)
      } finally {
        useTranscriptStore.getState().setSummaryUpdating(false)
      }
    }

    const timer = setInterval(updateSummary, 300_000)
    return () => clearInterval(timer)
  }, [geminiApiKey, isRecording])

  return (
    <ScrollArea
      className="h-full flex-1"
      onScrollCapture={(e: any) => {
        const el = e.currentTarget
        userScrolledRef.current = el.scrollTop < el.scrollHeight - el.clientHeight - 50
      }}
    >
      <div className="mx-auto w-full max-w-4xl space-y-4 px-5 py-6">
        {(isRecording || runningSummary) && (
          <div className="surface-panel overflow-hidden rounded-[1.75rem]">
            <button
              type="button"
              onClick={() => setSummaryOpen(open => !open)}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,rgba(139,92,246,0.18),rgba(45,212,191,0.16))] text-primary">
                  <Sparkles className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="panel-title block text-sm font-semibold text-foreground">
                    {isRecording ? 'Meeting Summary' : 'Final Meeting Summary'}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {lastSummaryAt ? `Last updated ${formatRelativeTime(lastSummaryAt, now)} ago` : 'Waiting for first 5-minute update'}
                  </span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                {isSummaryUpdating && <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />}
                {summaryOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </span>
            </button>
            {summaryOpen && (
              <div className="border-t border-border/50 px-5 py-4 text-sm leading-6 text-foreground">
                {runningSummary ? (
                  <MarkdownText text={runningSummary} />
                ) : (
                  <p className="text-muted-foreground">Summary will appear after the first automatic update.</p>
                )}
              </div>
            )}
          </div>
        )}

        {segments.length === 0 && (
          <div className="surface-panel flex min-h-[340px] flex-col items-center justify-center rounded-[1.9rem] border border-dashed px-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,rgba(139,92,246,0.16),rgba(45,212,191,0.14))] text-primary">
              {isRecording ? <Radio className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
            </div>
            <div className="panel-title text-base font-semibold text-foreground">
              {isRecording ? 'Listening for transcript text' : 'No transcript yet'}
            </div>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              {isRecording
                ? 'Final transcript segments will appear here as the meeting audio is processed.'
                : 'Start recording to generate a live, speaker-tagged transcript.'}
            </p>
          </div>
        )}
        {segments.map(segment => (
          <SpeakerBubble key={segment.id} segment={segment} />
        ))}
        <InterimDisplay />
        <div ref={bottomRef} />
      </div>
    </ScrollArea>
  )
}

// Isolated subscription so interim updates don't re-render the segment list.
function InterimDisplay() {
  const interimText = useTranscriptStore(s => s.interimText)
  if (!interimText) return null
  return (
    <div className="surface-panel rounded-[1.4rem] border-primary/18 bg-primary/10 px-5 py-4 text-sm italic text-primary">
      {interimText}
    </div>
  )
}

function formatRelativeTime(timestamp: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000))
  if (seconds < 60) return 'just now'

  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min`

  const hours = Math.floor(minutes / 60)
  return `${hours} hr`
}
