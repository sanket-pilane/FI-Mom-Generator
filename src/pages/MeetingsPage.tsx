import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Cloud, CloudOff, FileText, Folder, RefreshCw, Trash2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useMeetingStore, type MeetingRecord } from '../store/meetingStore'
import { fetchCloudMeetings, isCloudMeetingsConfigured } from '../utils/cloudMeetings'
import { formatMeetingRecord } from '../utils/meetingFiles'

export default function MeetingsPage() {
  const meetings = useMeetingStore(s => s.meetings)
  const deleteMeeting = useMeetingStore(s => s.deleteMeeting)
  const upsertMeetings = useMeetingStore(s => s.upsertMeetings)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [syncMessage, setSyncMessage] = useState('')
  const selectedMeeting = useMemo(
    () => meetings.find(meeting => meeting.id === selectedId) ?? null,
    [meetings, selectedId]
  )

  const refreshCloudMeetings = async () => {
    if (!isCloudMeetingsConfigured()) {
      setSyncMessage('Cloud database is not configured.')
      return
    }

    setSyncMessage('Refreshing cloud meetings...')
    try {
      const cloudMeetings = await fetchCloudMeetings()
      upsertMeetings(cloudMeetings)
      setSyncMessage(`Loaded ${cloudMeetings.length} cloud meetings.`)
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    refreshCloudMeetings()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (selectedMeeting) {
    return <MeetingDetail meeting={selectedMeeting} onBack={() => setSelectedId(null)} />
  }

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold">Meetings</h1>
          <p className="text-sm text-muted-foreground">Stopped recordings are saved locally and synced to the cloud database when configured.</p>
        </div>
        <Button variant="outline" onClick={refreshCloudMeetings}>
          <RefreshCw className="h-4 w-4" />
          Refresh Cloud
        </Button>
      </div>

      {syncMessage && (
        <div className="border-b border-border bg-background px-6 py-2 text-xs text-muted-foreground">
          {syncMessage}
        </div>
      )}

      <ScrollArea className="flex-1">
        <div className="mx-auto w-full max-w-5xl space-y-3 px-6 py-5">
          {meetings.length === 0 && (
            <div className="flex min-h-[300px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileText className="h-5 w-5" />
              </div>
              <div className="text-sm font-semibold">No saved meetings yet</div>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Create a new meeting recording from Transcript, then stop it to save and sync the transcript.
              </p>
            </div>
          )}

          {meetings.map(meeting => (
            <article
              key={meeting.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId(meeting.id)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') setSelectedId(meeting.id)
              }}
              className="cursor-pointer rounded-lg border border-border bg-card p-4 shadow-sm transition hover:border-primary/50 hover:shadow-md"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{meeting.title}</h2>
                    <CloudStatus meeting={meeting} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{new Date(meeting.createdAt).toLocaleString()}</span>
                    <span>{formatDuration(meeting.durationSeconds)}</span>
                    <span>{meeting.segments.length} transcript segments</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Folder className="h-3 w-3" />
                    <span className="truncate">{meeting.filePath || meeting.fileName}</span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={(event) => {
                    event.stopPropagation()
                    deleteMeeting(meeting.id)
                  }}
                  title="Delete meeting"
                >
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

              {meeting.summary && (
                <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
                  <SummaryMini title="Key discussion" items={meeting.summary.keyDiscussion} />
                  <SummaryMini title="Decisions" items={meeting.summary.decisions} />
                  <SummaryMini title="Blockers" items={meeting.summary.blockers} />
                  <SummaryMini title="Next steps" items={meeting.summary.nextSteps} />
                </div>
              )}
            </article>
          ))}
        </div>
      </ScrollArea>
    </div>
  )
}

function MeetingDetail({ meeting, onBack }: { meeting: MeetingRecord; onBack: () => void }) {
  const transcriptText = meeting.transcriptText || formatMeetingRecord(meeting)

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-6 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="icon-sm" onClick={onBack} title="Back to meetings">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-lg font-semibold">{meeting.title}</h1>
              <CloudStatus meeting={meeting} />
            </div>
            <p className="text-sm text-muted-foreground">
              {new Date(meeting.startedAt ?? meeting.createdAt).toLocaleString()} · {formatDuration(meeting.durationSeconds)}
            </p>
          </div>
        </div>
        <Badge variant="outline" className="rounded-md">{meeting.fileName}</Badge>
      </div>

      <ScrollArea className="flex-1">
        <div className="mx-auto grid w-full max-w-6xl gap-4 px-6 py-5 xl:grid-cols-[0.9fr_1.1fr]">
          <section className="space-y-3 rounded-lg border border-border bg-card p-4 shadow-sm">
            <h2 className="font-semibold">Chat Summary</h2>
            {meeting.summary ? (
              <div className="space-y-3">
                <SummaryBlock title="Key discussion" items={meeting.summary.keyDiscussion} />
                <SummaryBlock title="Decisions" items={meeting.summary.decisions} />
                <SummaryBlock title="Blockers" items={meeting.summary.blockers} />
                <SummaryBlock title="Next steps" items={meeting.summary.nextSteps} />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No summary was saved for this meeting.</p>
            )}
          </section>

          <section className="rounded-lg border border-border bg-card p-4 shadow-sm">
            <h2 className="font-semibold">Transcript</h2>
            <div className="mt-3 max-h-[calc(100vh-220px)] overflow-auto rounded-lg border border-border bg-background p-4">
              {meeting.segments.length > 0 ? (
                <div className="space-y-3">
                  {meeting.segments.map(segment => (
                    <div key={segment.id} className="rounded-lg border border-border bg-card px-3 py-2 text-sm leading-6">
                      <div className="mb-1 flex items-center justify-between gap-3">
                        <span className="font-semibold" style={{ color: segment.speakerColor }}>{segment.speakerName}</span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {new Date(segment.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p>{segment.text}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <pre className="whitespace-pre-wrap text-sm leading-6">{transcriptText}</pre>
              )}
            </div>
          </section>
        </div>
      </ScrollArea>
    </div>
  )
}

function CloudStatus({ meeting }: { meeting: MeetingRecord }) {
  if (meeting.cloudSyncStatus === 'synced') {
    return (
      <Badge variant="secondary" className="gap-1 rounded-md text-emerald-600">
        <Cloud className="h-3 w-3" />
        Synced
      </Badge>
    )
  }

  if (meeting.cloudSyncStatus === 'pending') {
    return <Badge variant="secondary" className="rounded-md">Syncing</Badge>
  }

  if (meeting.cloudSyncStatus === 'failed') {
    return (
      <Badge variant="outline" className="gap-1 rounded-md text-destructive" title={meeting.cloudSyncError}>
        <CloudOff className="h-3 w-3" />
        Failed
      </Badge>
    )
  }

  return <Badge variant="outline" className="rounded-md">Local</Badge>
}

function SummaryMini({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <div className="text-xs font-semibold uppercase tracking-normal text-muted-foreground">{title}</div>
      <p className="mt-1 max-h-16 overflow-hidden text-sm leading-5">{items[0] || 'None detected.'}</p>
    </div>
  )
}

function SummaryBlock({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-normal text-muted-foreground">{title}</h3>
      <ul className="mt-1 space-y-1 text-sm leading-6">
        {items.map((item, index) => <li key={`${title}-${index}`}>- {item}</li>)}
      </ul>
    </div>
  )
}

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`
}
