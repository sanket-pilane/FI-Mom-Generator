import { memo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Pencil } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import type { TranscriptSegment } from '../store/transcriptStore'
import { useTranscriptStore } from '../store/transcriptStore'

interface Props { segment: TranscriptSegment }

function SpeakerBubbleInner({ segment }: Props) {
  const [editing, setEditing] = useState(false)
  const updateSegment = useTranscriptStore(s => s.updateSegment)
  const hasMeta = segment.lowConfidence || segment.isRepaired || segment.isManuallyEdited

  return (
    <div className="group flex items-end gap-3.5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300">
      <div className="mb-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-[0.9rem] border border-white/10 text-xs font-bold text-white shadow-soft" style={{ background: `linear-gradient(135deg, ${segment.speakerColor}, color-mix(in srgb, ${segment.speakerColor} 64%, black))` }}>
        {segment.speakerName.slice(0, 1).toUpperCase()}
      </div>

      <div className="flex max-w-[88%] flex-col gap-1.5">
        <div className="flex items-center gap-2 px-1.5">
          <span className="panel-title text-xs font-semibold" style={{ color: segment.speakerColor }}>
            {segment.speakerName}
          </span>
          <span className="font-mono text-[10px] tracking-[0.18em] text-muted-foreground/55 uppercase">
            {new Date(segment.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>

        <div className="surface-panel relative rounded-[1.5rem] rounded-bl-md px-3 py-2.5 transition-all duration-300 group-hover:border-primary/14 group-hover:bg-card/92">
          <p
            className={`text-[13px] leading-5 text-foreground/92 ${segment.lowConfidence ? 'decoration-wavy decoration-amber-400/50 underline underline-offset-4' : ''}`}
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
            {hasMeta && (
              <span className="inline-flex items-center gap-1.5 ml-2 align-middle">
                {segment.lowConfidence && (
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger>
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-500/10 text-amber-400">
                          <AlertTriangle className="h-3 w-3" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>Confidence: {Math.round(segment.confidence * 100)}%</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}
                {segment.isRepaired && (
                  <span className="inline-flex h-6 items-center gap-1 rounded-full border border-secondary/28 bg-secondary/16 px-2 text-[10px] font-semibold tracking-[0.08em] text-secondary-foreground motion-safe:animate-in motion-safe:fade-in">
                    <CheckCircle2 className="h-3 w-3" /> AI
                  </span>
                )}
                {segment.isManuallyEdited && (
                  <span className="inline-flex h-6 items-center gap-1 rounded-full border border-blue-400/20 bg-blue-400/10 px-2 text-[10px] font-semibold tracking-[0.08em] text-blue-300">
                    <Pencil className="h-3 w-3" /> Edited
                  </span>
                )}
              </span>
            )}
          </p>
        </div>
      </div>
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