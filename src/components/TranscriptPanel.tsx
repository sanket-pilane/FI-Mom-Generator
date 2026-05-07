import { useEffect, useRef } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { SpeakerBubble } from './SpeakerBubble'
import { useTranscriptStore } from '../store/transcriptStore'
import { FileText, Radio } from 'lucide-react'

export function TranscriptPanel() {
  const { segments, interimText, isRecording } = useTranscriptStore()
  const bottomRef = useRef<HTMLDivElement>(null)
  const userScrolledRef = useRef(false)

  // Auto-scroll to bottom unless user has scrolled up
  useEffect(() => {
    if (!userScrolledRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [segments])

  return (
    <ScrollArea
      className="flex-1 h-full bg-slate-50"
      onScrollCapture={(e: any) => {
        const el = e.currentTarget
        userScrolledRef.current = el.scrollTop < el.scrollHeight - el.clientHeight - 50
      }}
    >
      <div className="mx-auto w-full max-w-5xl space-y-3 px-4 py-5">
        {segments.length === 0 && (
          <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 text-center shadow-sm">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              {isRecording ? <Radio className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
            </div>
            <div className="text-sm font-semibold text-slate-900">
              {isRecording ? 'Listening for transcript text' : 'No transcript yet'}
            </div>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              {isRecording
                ? 'Final transcript segments will appear here as the meeting audio is processed.'
                : 'Start recording to generate a live, speaker-tagged transcript.'}
            </p>
          </div>
        )}
        {segments.map(segment => (
          <SpeakerBubble key={segment.id} segment={segment} />
        ))}
        {interimText && (
          <div className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm italic text-blue-700 shadow-sm">
            {interimText}
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </ScrollArea>
  )
}
