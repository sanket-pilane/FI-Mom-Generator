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
    <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-border bg-background/80 px-5 py-2.5">
      {speakers.length === 0 ? (
        <span className="text-sm text-muted-foreground">Add attendees in setup to track speakers.</span>
      ) : speakers.map(s => (
        <Badge
          key={s.id}
          variant="outline"
          className="h-7 gap-2 rounded-full border-border bg-card px-3 text-foreground shadow-sm"
        >
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
          <span className="font-medium">{s.name}</span>
          <span className="text-xs text-muted-foreground">{turnCounts[s.id] || 0}</span>
        </Badge>
      ))}
    </div>
  )
}
