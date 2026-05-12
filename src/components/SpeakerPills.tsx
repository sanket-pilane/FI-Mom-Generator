import { speakerMapper } from '../utils/speakerMapper'
import { useTranscriptStore } from '../store/transcriptStore'
import { Badge } from '@/components/ui/badge'

export function SpeakerPills() {
  const segments = useTranscriptStore(s => s.segments)
  const speakers = speakerMapper.getAll()
  
  // Count turns per speaker
  const turnCounts = segments.reduce((acc, s) => {
    acc[s.speakerId] = (acc[s.speakerId] || 0) + 1
    return acc
  }, {} as Record<number, number>)

  return (
    <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-border/60 bg-background/40 px-5 py-2.5 backdrop-blur-sm">
      {speakers.length === 0 ? (
        <span className="text-sm text-muted-foreground">Add attendees in setup to track speakers.</span>
      ) : speakers.map(s => (
        <Badge
          key={s.id}
          variant="outline"
          className="h-7 gap-2 rounded-full border-border bg-card/70 px-3 text-foreground shadow-sm backdrop-blur-sm transition-transform duration-150 motion-safe:hover:scale-105"
          title={`${s.role || 'Speaker'} — ${turnCounts[s.id] || 0} turns`}
        >
          <span
            className="h-2.5 w-2.5 rounded-full shadow-[0_0_8px_var(--pill-color)]"
            style={{ background: s.color, ['--pill-color' as never]: s.color }}
          />
          <span className="font-medium">{s.name}</span>
          <span className="text-xs text-muted-foreground">{turnCounts[s.id] || 0}</span>
        </Badge>
      ))}
    </div>
  )
}
