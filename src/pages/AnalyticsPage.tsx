import { BarChart3, Clock, FileText, Users } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { useMeetingStore } from '../store/meetingStore'

export default function AnalyticsPage() {
  const meetings = useMeetingStore(s => s.meetings)
  const totalDuration = meetings.reduce((sum, meeting) => sum + meeting.durationSeconds, 0)
  const totalSegments = meetings.reduce((sum, meeting) => sum + meeting.segments.length, 0)
  const speakers = Array.from(new Set(meetings.flatMap(meeting => meeting.speakers)))
  const avgDuration = meetings.length ? Math.round(totalDuration / meetings.length) : 0
  const recent = meetings.slice(0, 5)

  return (
    <div className="page-shell flex h-full flex-col">
      <div className="glass shrink-0 border-b border-border/50 px-6 py-5">
        <h1 className="panel-title text-2xl font-bold text-foreground/90">Analytics</h1>
        <p className="text-sm text-muted-foreground/80">Live rollups from saved meeting recordings.</p>
      </div>

      <ScrollArea className="flex-1">
        <div className="mx-auto w-full max-w-6xl space-y-6 px-6 py-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard icon={FileText} label="Saved meetings" value={String(meetings.length)} />
            <MetricCard icon={Clock} label="Total recording time" value={formatDuration(totalDuration)} />
            <MetricCard icon={BarChart3} label="Transcript segments" value={String(totalSegments)} />
            <MetricCard icon={Users} label="Unique speakers" value={String(speakers.length)} />
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
            <section className="premium-glass p-5">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-foreground/90">Recent Meetings</h2>
                  <p className="text-xs text-muted-foreground/80">Newest saved recordings with transcript density.</p>
                </div>
                <Badge variant="secondary" className="rounded-full shadow-soft font-medium">Avg {formatDuration(avgDuration)}</Badge>
              </div>

              <div className="space-y-3">
                {recent.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border/60 bg-background/50 px-4 py-8 text-center text-sm text-muted-foreground/80">
                    Analytics will appear after your first recording is stopped and saved.
                  </div>
                )}
                {recent.map(meeting => (
                  <div key={meeting.id} className="group relative overflow-hidden rounded-xl border border-border/50 bg-card/50 p-4 transition-all duration-300 hover:bg-muted/30 shadow-hover-lift">
                    <div className="absolute left-0 top-0 h-full w-1 bg-gradient-to-b from-blue-500 to-violet-500 opacity-50 transition-opacity group-hover:opacity-100" />
                    <div className="flex flex-wrap items-center justify-between gap-2 pl-2">
                      <div className="font-semibold text-foreground/90">{meeting.title}</div>
                      <div className="text-xs font-medium text-muted-foreground">{formatDuration(meeting.durationSeconds)}</div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-3 pl-2 text-xs font-medium text-muted-foreground/70">
                      <span className="flex items-center gap-1.5"><FileText className="h-3 w-3" /> {meeting.segments.length} segments</span>
                      <span className="flex items-center gap-1.5"><Users className="h-3 w-3" /> {meeting.speakers.length} speakers</span>
                      <span className="flex items-center gap-1.5"><Clock className="h-3 w-3" /> {new Date(meeting.startedAt ?? meeting.createdAt).toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="premium-glass p-5">
              <h2 className="text-lg font-semibold tracking-tight text-foreground/90">Speaker Activity</h2>
              <p className="text-xs text-muted-foreground/80">Turn counts across saved meetings.</p>
              <div className="mt-4 space-y-3">
                {getSpeakerActivity(meetings).map(item => (
                  <div key={item.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span>{item.name}</span>
                      <span className="text-muted-foreground">{item.turns}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-violet-600" style={{ width: `${item.percent}%` }} />
                    </div>
                  </div>
                ))}
                {meetings.length === 0 && (
                  <div className="rounded-lg border border-dashed border-border bg-background px-4 py-8 text-center text-sm text-muted-foreground">
                    No speaker activity yet.
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      </ScrollArea>
    </div>
  )
}

function MetricCard({ icon: Icon, label, value }: { icon: typeof FileText; label: string; value: string }) {
  return (
    <div className="premium-card group p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground/80">{label}</p>
          <div className="text-3xl font-bold tracking-tighter text-foreground/90">{value}</div>
        </div>
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform duration-300 group-hover:scale-110 shadow-soft">
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </div>
  )
}

function getSpeakerActivity(meetings: ReturnType<typeof useMeetingStore.getState>['meetings']) {
  const counts = new Map<string, number>()
  meetings.forEach(meeting => {
    meeting.segments.forEach(segment => {
      counts.set(segment.speakerName, (counts.get(segment.speakerName) ?? 0) + 1)
    })
  })

  const max = Math.max(...counts.values(), 1)
  return Array.from(counts.entries())
    .map(([name, turns]) => ({ name, turns, percent: Math.max(6, Math.round((turns / max) * 100)) }))
    .sort((a, b) => b.turns - a.turns)
    .slice(0, 8)
}

function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  if (hours > 0) return `${hours}h ${mins}m`
  if (mins > 0) return `${mins}m ${secs}s`
  return `${secs}s`
}
