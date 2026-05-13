import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Calendar, Cloud, CloudOff, FileText, Folder, LayoutGrid, List, RefreshCw, Search, Trash2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { CalendarView, type CalendarItem } from '../components/CalendarView'
import { useMeetingStore, type MeetingRecord } from '../store/meetingStore'
import { useMOMArchiveStore } from '../store/momArchiveStore'
import { fetchCloudMeetings, isCloudMeetingsConfigured } from '../utils/cloudMeetings'
import { formatMeetingRecord } from '../utils/meetingFiles'
import { formatMOMAsText } from '../utils/momFormatter'

export default function MeetingsPage() {
  const meetings = useMeetingStore(s => s.meetings)
  const deleteMeeting = useMeetingStore(s => s.deleteMeeting)
  const upsertMeetings = useMeetingStore(s => s.upsertMeetings)
  const generatedMOMs = useMOMArchiveStore(s => s.moms)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [syncMessage, setSyncMessage] = useState('')
  const [search, setSearch] = useState('')
  const [platform, setPlatform] = useState('all')
  const [attendee, setAttendee] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [calendarCursor, setCalendarCursor] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const selectedMeeting = useMemo(
    () => meetings.find(meeting => meeting.id === selectedId) ?? null,
    [meetings, selectedId]
  )
  const platforms = useMemo(() => unique(meetings.map(meeting => meeting.platform || 'Unknown')), [meetings])
  const attendees = useMemo(() => unique(meetings.flatMap(meeting => meeting.speakers)), [meetings])
  const filteredMeetings = useMemo(() => {
    const query = search.trim().toLowerCase()
    const from = fromDate ? new Date(fromDate).getTime() : 0
    const to = toDate ? new Date(`${toDate}T23:59:59`).getTime() : Number.POSITIVE_INFINITY

    return meetings.filter(meeting => {
      const meetingTime = meeting.startedAt ?? meeting.createdAt
      const transcript = `${meeting.title} ${meeting.transcriptText || ''} ${meeting.segments.map(segment => `${segment.speakerName} ${segment.text}`).join(' ')}`.toLowerCase()
      const matchingMOMs = findRelatedMOMs(meeting, generatedMOMs).map(record => formatMOMAsText(record.mom).toLowerCase()).join(' ')

      return (!query || transcript.includes(query) || matchingMOMs.includes(query))
        && (platform === 'all' || (meeting.platform || 'Unknown') === platform)
        && (attendee === 'all' || meeting.speakers.includes(attendee))
        && meetingTime >= from
        && meetingTime <= to
    })
  }, [attendee, fromDate, generatedMOMs, meetings, platform, search, toDate])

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
          <h1 className="text-lg font-semibold">Meeting History</h1>
          <p className="text-sm text-muted-foreground">Search transcripts and generated MOMs across all saved meetings.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-border bg-card p-0.5">
            <Button
              variant={view === 'list' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setView('list')}
              className="h-7 gap-1.5 px-3 text-xs"
            >
              <List className="h-3.5 w-3.5" />
              List
            </Button>
            <Button
              variant={view === 'calendar' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setView('calendar')}
              className="h-7 gap-1.5 px-3 text-xs"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Calendar
            </Button>
          </div>
          <Button variant="outline" onClick={refreshCloudMeetings}>
            <RefreshCw className="h-4 w-4" />
            Refresh Cloud
          </Button>
        </div>
      </div>

      {syncMessage && (
        <div className="border-b border-border bg-background px-6 py-2 text-xs text-muted-foreground">
          {syncMessage}
        </div>
      )}

      <div className="grid shrink-0 gap-3 border-b border-border bg-background px-6 py-3 md:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
        <label className="flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search transcripts or MOMs..." className="min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        <select value={platform} onChange={event => setPlatform(event.target.value)} className="h-9 rounded-lg border border-border bg-card px-3 text-sm">
          <option value="all">All platforms</option>
          {platforms.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={attendee} onChange={event => setAttendee(event.target.value)} className="h-9 rounded-lg border border-border bg-card px-3 text-sm">
          <option value="all">All attendees</option>
          {attendees.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} className="min-w-0 bg-transparent outline-none" />
        </label>
        <input type="date" value={toDate} onChange={event => setToDate(event.target.value)} className="h-9 rounded-lg border border-border bg-card px-3 text-sm outline-none" />
      </div>

      {view === 'calendar' && (
        <CalendarView
          items={filteredMeetings.map<CalendarItem>(meeting => ({
            id: meeting.id,
            date: new Date(meeting.startedAt ?? meeting.createdAt),
            title: meeting.title || 'Untitled',
            subtitle: new Date(meeting.startedAt ?? meeting.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          }))}
          cursor={calendarCursor}
          onCursorChange={setCalendarCursor}
          onItemClick={setSelectedId}
          emptyDayLabel="No meetings on this day."
        />
      )}

      {view === 'list' && (
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto w-full max-w-5xl space-y-3 px-6 py-5">
          {filteredMeetings.length === 0 && (
            <div className="flex min-h-[300px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileText className="h-5 w-5" />
              </div>
              <div className="text-sm font-semibold">{meetings.length === 0 ? 'No saved meetings yet' : 'No matching meetings'}</div>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Create a new meeting recording from Transcript, then stop it to save and sync the transcript.
              </p>
            </div>
          )}

          {filteredMeetings.map(meeting => (
            <article
              key={meeting.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId(meeting.id)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') setSelectedId(meeting.id)
              }}
              className="cursor-pointer rounded-lg border border-border bg-card p-4 shadow-sm transition-all duration-200 hover:border-primary/50 hover:shadow-md motion-safe:hover:-translate-y-0.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{meeting.title}</h2>
                    <CloudStatus meeting={meeting} />
                    <Badge variant="outline" className="rounded-md">{meeting.platform || 'Unknown'}</Badge>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{new Date(meeting.createdAt).toLocaleString()}</span>
                    <span>{formatDuration(meeting.durationSeconds)}</span>
                  <span>{meeting.segments.length} transcript segments</span>
                    <span>{findRelatedMOMs(meeting, generatedMOMs).length} MOMs</span>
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
      )}
    </div>
  )
}

function MeetingDetail({ meeting, onBack }: { meeting: MeetingRecord; onBack: () => void }) {
  const transcriptText = meeting.transcriptText || formatMeetingRecord(meeting)
  const generatedMOMs = useMOMArchiveStore(s => s.moms)
  const relatedMOMs = findRelatedMOMs(meeting, generatedMOMs)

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
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="rounded-md">{meeting.platform || 'Unknown'}</Badge>
          <Badge variant="outline" className="rounded-md">{meeting.fileName}</Badge>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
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
            <div className="border-t border-border pt-3">
              <h2 className="font-semibold">Generated MOMs</h2>
              <div className="mt-2 space-y-2">
                {relatedMOMs.length === 0 && <p className="text-sm text-muted-foreground">No generated MOM linked by title or date yet.</p>}
                {relatedMOMs.map(record => (
                  <details key={record.id} className="rounded-lg border border-border bg-background p-3">
                    <summary className="cursor-pointer text-sm font-medium">{record.title}</summary>
                    <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap text-xs leading-5">{formatMOMAsText(record.mom)}</pre>
                  </details>
                ))}
              </div>
            </div>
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

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b))
}

function findRelatedMOMs(meeting: MeetingRecord, records: ReturnType<typeof useMOMArchiveStore.getState>['moms']) {
  const meetingDate = new Date(meeting.startedAt ?? meeting.createdAt).toLocaleDateString()
  const meetingTitle = (meeting.title || '').toLowerCase()
  return records.filter(record => {
    if (!record) return false
    const recordDate = record.meetingDate ? new Date(record.meetingDate).toLocaleDateString() : ''
    const recordTitle = (record.title || '').toLowerCase()
    return (recordDate && recordDate === meetingDate)
      || (recordTitle && meetingTitle && recordTitle.includes(meetingTitle))
      || (recordTitle && meetingTitle && meetingTitle.includes(recordTitle))
  })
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
