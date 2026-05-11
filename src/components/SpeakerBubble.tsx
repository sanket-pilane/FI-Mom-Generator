import { memo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Pencil } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import type { TranscriptSegment } from '../store/transcriptStore'
import { useTranscriptStore } from '../store/transcriptStore'

interface Props { segment: TranscriptSegment }

function SpeakerBubbleInner({ segment }: Props) {
  const [editing, setEditing] = useState(false)
  const updateSegment = useTranscriptStore(s => s.updateSegment)

  return (
    <div className="group flex items-start gap-3">
      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm" style={{ background: segment.speakerColor }}>
        {segment.speakerName.slice(0, 1).toUpperCase()}
      </div>

      <div className="min-w-0 flex-1 rounded-lg border border-border bg-card px-4 py-3 shadow-sm transition-all hover:shadow-md">
        <div className="mb-1.5 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold tracking-normal" style={{ color: segment.speakerColor }}>
            {segment.speakerName}
          </span>
          {segment.lowConfidence && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger>
                  <Badge variant="outline" className="gap-1 border-amber-200 bg-amber-50 px-1.5 text-xs text-amber-700">
                    <AlertTriangle className="h-3 w-3" />
                    Low confidence
                  </Badge>
                </TooltipTrigger>
                <TooltipContent>Confidence: {Math.round(segment.confidence * 100)}%</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {segment.isRepaired && (
            <Badge variant="outline" className="gap-1 border-emerald-200 bg-emerald-50 px-1.5 text-xs text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              AI corrected
            </Badge>
          )}
          {segment.isManuallyEdited && (
            <Badge variant="outline" className="gap-1 border-blue-200 bg-blue-50 px-1.5 text-xs text-blue-700">
              <Pencil className="h-3 w-3" />
              Edited
            </Badge>
          )}
        </div>

        <p
          className={`text-sm leading-6 text-foreground ${segment.lowConfidence ? 'decoration-wavy decoration-amber-400 underline underline-offset-2' : ''}`}
          contentEditable={editing}
          suppressContentEditableWarning
          onDoubleClick={() => setEditing(true)}
          onBlur={(e) => {
            setEditing(false)
            const newText = e.currentTarget.textContent || ''
            if (newText !== segment.text) {
              updateSegment(segment.id, { text: newText, isManuallyEdited: true })
            }
          }}
        >
          {segment.text}
        </p>
      </div>

      <span className="mt-1 shrink-0 rounded-md bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground">
        {new Date(segment.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </span>
    </div>
  )
}

export const SpeakerBubble = memo(SpeakerBubbleInner, (prev, next) => {
  const a = prev.segment
  const b = next.segment
  return (
    a.id === b.id &&
    a.text === b.text &&
    a.speakerName === b.speakerName &&
    a.speakerColor === b.speakerColor &&
    a.lowConfidence === b.lowConfidence &&
    a.isRepaired === b.isRepaired &&
    a.isManuallyEdited === b.isManuallyEdited &&
    a.confidence === b.confidence
  )
})
