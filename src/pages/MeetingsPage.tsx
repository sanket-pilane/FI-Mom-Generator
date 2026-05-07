import { FileText, Trash2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useMeetingStore } from '../store/meetingStore'

export default function MeetingsPage() {
  const meetings = useMeetingStore(s => s.meetings)
  const deleteMeeting = useMeetingStore(s => s.deleteMeeting)

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="border-b border-border bg-card px-6 py-4">
        <h1 className="text-lg font-semibold">Meetings</h1>
        <p className="text-sm text-muted-foreground">Stopped recordings are saved here automatically.</p>
      </div>

      <ScrollArea className="flex-1">
        <div className="mx-auto w-full max-w-5xl space-y-3 px-6 py-5">
          {meetings.length === 0 && (
            <div className="flex min-h-[300px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileText className="h-5 w-5" />
              </div>
              <div className="text-sm font-semibold">No saved meetings yet</div>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Create a new meeting recording from Transcript, then stop it to save the transcript here.
              </p>
            </div>
          )}

          {meetings.map(meeting => (
            <article key={meeting.id} className="rounded-lg border border-border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{meeting.title}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{new Date(meeting.createdAt).toLocaleString()}</span>
                    <span>{formatDuration(meeting.durationSeconds)}</span>
                    <span>{meeting.segments.length} transcript segments</span>
                  </div>
                </div>
                <Button variant="ghost" size="icon-sm" onClick={() => deleteMeeting(meeting.id)} title="Delete meeting">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {meeting.speakers.map(speaker => (
                  <Badge key={speaker} variant="secondary" className="gap-1.5 rounded-md">
                    <Users className="h-3 w-3" />
                    {speaker}
                  </Badge>
                ))}
              </div>

              <div className="mt-4 max-h-56 space-y-2 overflow-auto rounded-lg border border-border bg-background p-3">
                {meeting.segments.slice(0, 12).map(segment => (
                  <div key={segment.id} className="text-sm leading-6">
                    <span className="font-semibold" style={{ color: segment.speakerColor }}>{segment.speakerName}: </span>
                    <span>{segment.text}</span>
                  </div>
                ))}
                {meeting.segments.length > 12 && (
                  <div className="text-xs text-muted-foreground">+ {meeting.segments.length - 12} more segments</div>
                )}
              </div>
            </article>
          ))}
        </div>
      </ScrollArea>
    </div>
  )
}

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`
}
