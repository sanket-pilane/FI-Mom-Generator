import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai'
import { ArrowLeft, Bot, Calendar, Check, ChevronDown, ChevronRight, Cloud, CloudOff, ExternalLink, FileText, Folder, FolderOpen, GitBranch, LayoutGrid, List, Loader2, Mic, MicOff, Pencil, Plus, RefreshCw, Search, Send, Sparkles, Trash2, Users, Volume2, X, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { PremiumSelect } from '../components/ui/premium-select'
import { EmptyState } from '../components/ui/EmptyState'
import { CalendarView, type CalendarItem } from '../components/CalendarView'
import { useMeetingStore, type MeetingRecord } from '../store/meetingStore'
import type { MeetingType } from '../store/transcriptStore'
import { useMOMArchiveStore, type GeneratedMOMRecord } from '../store/momArchiveStore'
import { useSettingsStore } from '../store/settingsStore'
import { fetchCloudMeetings, isCloudMeetingsConfigured } from '../utils/cloudMeetings'
import { formatMeetingRecord } from '../utils/meetingFiles'
import { formatMOMAsText } from '../utils/momFormatter'
import { streamLLM, isLLMConfigured } from '../utils/llmClient'
import { retrieveRelevantSegments, formatSegmentsForAi, streamThreadAiAnswer } from '../utils/meetingAi'
import { useThreadStore } from '../store/threadStore'
import { MindmapCanvas } from '../components/MindmapCanvas'

interface MeetingsPageProps {
  onStartNewMeeting?: () => void
}

const getMeetingTypeGradient = (type?: string) => {
  switch (type) {
    case 'requirement_gathering':
      return 'from-emerald-500 to-teal-500'
    case 'sprint_review':
      return 'from-violet-500 to-fuchsia-500'
    case 'client_review':
      return 'from-amber-500 to-rose-500'
    case 'internal_standup':
      return 'from-cyan-500 to-blue-500'
    case 'general':
    default:
      return 'from-blue-500 to-indigo-500'
  }
}

export default function MeetingsPage({ onStartNewMeeting }: MeetingsPageProps) {
  const meetings = useMeetingStore(s => s.meetings)
  const deleteMeeting = useMeetingStore(s => s.deleteMeeting)
  const upsertMeetings = useMeetingStore(s => s.upsertMeetings)
  const updateMeeting = useMeetingStore(s => s.updateMeeting)
  const generatedMOMs = useMOMArchiveStore(s => s.moms)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null)
  const [editTitleValue, setEditTitleValue] = useState('')
  const [syncMessage, setSyncMessage] = useState('')
  const [search, setSearch] = useState('')
  const [platform, setPlatform] = useState('all')
  const [attendee, setAttendee] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [view, setView] = useState<'list' | 'calendar' | 'threads'>('list')
  const [expandedIds, setExpandedIds] = useState<string[]>([])
  const [expandedDates, setExpandedDates] = useState<string[]>([])
  const [calendarCursor, setCalendarCursor] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })

  const startEditingTitle = (event: React.MouseEvent, id: string, currentTitle: string) => {
    event.stopPropagation()
    setEditingTitleId(id)
    setEditTitleValue(currentTitle)
  }

  const saveMeetingTitle = (event: React.MouseEvent | React.KeyboardEvent, id: string) => {
    event.stopPropagation()
    if (editTitleValue.trim()) {
      updateMeeting(id, { title: editTitleValue.trim() })
    }
    setEditingTitleId(null)
  }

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

  const toggleExpanded = (id: string) => {
    setExpandedIds(current => current.includes(id)
      ? current.filter(item => item !== id)
      : [...current, id]
    )
  }

  const toggleDateGroup = (dateKey: string) => {
    setExpandedDates(current => current.includes(dateKey)
      ? current.filter(d => d !== dateKey)
      : [...current, dateKey]
    )
  }

  if (selectedMeeting) {
    return <MeetingDetail meeting={selectedMeeting} onBack={() => setSelectedId(null)} />
  }

  return (
    <div className="page-shell flex h-full flex-col">
      <div className="glass flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/50 px-6 py-5">
        <div>
          <h1 className="panel-title text-2xl font-bold text-foreground/90">Meeting History</h1>
          <p className="text-sm text-muted-foreground/80">Search transcripts and generated MOMs across all saved meetings.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="surface-subtle flex items-center rounded-2xl p-0.5">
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
            <Button
              variant={view === 'threads' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setView('threads')}
              className="h-7 gap-1.5 px-3 text-xs"
            >
              <GitBranch className="h-3.5 w-3.5" />
              Threads
            </Button>
          </div>
          <Button variant="outline" onClick={refreshCloudMeetings}>
            <RefreshCw className="h-4 w-4" />
            Refresh Cloud
          </Button>
        </div>
      </div>

      {syncMessage && (
        <div className="border-b border-border/50 bg-background/40 px-6 py-2 text-xs text-muted-foreground">
          {syncMessage}
        </div>
      )}

      {view !== 'threads' && (
        <div className="grid shrink-0 gap-3 border-b border-border/50 bg-background/30 px-6 py-4 md:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
          <label className="surface-subtle flex h-10 items-center gap-2 rounded-xl px-3 text-sm">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search transcripts or MOMs..." className="min-w-0 flex-1 bg-transparent outline-none" />
          </label>
          <PremiumSelect
            value={platform}
            onChange={event => setPlatform(event.target.value)}
            className="h-10 text-sm"
          >
            <option value="all">All platforms</option>
            {platforms.map(item => <option key={item} value={item}>{item}</option>)}
          </PremiumSelect>
          <PremiumSelect
            value={attendee}
            onChange={event => setAttendee(event.target.value)}
            className="h-10 text-sm"
          >
            <option value="all">All attendees</option>
            {attendees.map(item => <option key={item} value={item}>{item}</option>)}
          </PremiumSelect>
          <label className="surface-subtle flex h-10 items-center gap-2 rounded-xl px-3 text-sm">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} className="min-w-0 bg-transparent outline-none" />
          </label>
          <input type="date" value={toDate} onChange={event => setToDate(event.target.value)} className="surface-subtle h-10 rounded-xl px-3 text-sm outline-none" />
        </div>
      )}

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
        <div className="mx-auto w-full max-w-5xl space-y-4 px-6 py-5">
          {filteredMeetings.length === 0 && (
            <EmptyState
              icon={FileText}
              title={meetings.length === 0 ? 'No saved meetings yet' : 'No matching meetings'}
              description={meetings.length === 0 ? 'Create a new meeting recording from the Transcript section, then stop it to save.' : 'Try adjusting your filters or search keywords to find the desired meeting.'}
              actionLabel={meetings.length === 0 ? 'Start Recording' : undefined}
              onAction={onStartNewMeeting}
            />
          )}

          {groupMeetingsByDate(filteredMeetings).map(({ dateKey, dateLabel, items }) => {
            const isExpanded = expandedDates.includes(dateKey)
            return (
              <div key={dateKey}>
                {/* Date folder header */}
                <button
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors hover:bg-muted/40"
                  onClick={() => toggleDateGroup(dateKey)}
                >
                  {isExpanded
                    ? <FolderOpen className="h-4 w-4 text-primary" />
                    : <Folder className="h-4 w-4 text-primary" />
                  }
                  <span className="text-foreground/90">{dateLabel}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {items.length} {items.length === 1 ? 'meeting' : 'meetings'}
                  </span>
                  {isExpanded
                    ? <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground" />
                    : <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
                  }
                </button>

                {/* Meeting items — indented under folder */}
                {isExpanded && (
                  <div className="ml-6 mt-2 space-y-2 border-l border-border/50 pl-4">
                    {items.map(meeting => (
                      <article
                        key={meeting.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedId(meeting.id)}
                        onKeyDown={event => {
                          if (event.key === 'Enter' || event.key === ' ') setSelectedId(meeting.id)
                        }}
                        className="group premium-glass shadow-hover-lift relative cursor-pointer overflow-hidden rounded-[1.45rem] px-4 py-3.5 transition-all duration-300 hover:bg-muted/20"
                      >
                        <div className={`absolute left-0 top-0 h-full w-1.5 bg-gradient-to-b ${getMeetingTypeGradient(meeting.meetingType)} opacity-60 transition-opacity group-hover:opacity-100`} />
                        <div className="flex items-start justify-between gap-3 pl-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                              {editingTitleId === meeting.id ? (
                                <div className="flex items-center gap-1 flex-1 min-w-0" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                                  <input
                                    value={editTitleValue}
                                    onChange={e => setEditTitleValue(e.target.value)}
                                    onKeyDown={e => {
                                      e.stopPropagation()
                                      if (e.key === 'Enter') saveMeetingTitle(e, meeting.id)
                                      if (e.key === 'Escape') setEditingTitleId(null)
                                    }}
                                    className="bg-background/80 text-foreground border border-primary/30 rounded-lg px-2 py-0.5 text-[14px] focus:outline-none focus:border-primary w-full max-w-xs h-7"
                                    autoFocus
                                  />
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={(e) => saveMeetingTitle(e, meeting.id)}
                                    className="h-6 w-6 shrink-0 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10"
                                    title="Save title"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={(e) => { e.stopPropagation(); setEditingTitleId(null) }}
                                    className="h-6 w-6 shrink-0 text-red-400 hover:text-red-300 hover:bg-red-500/10"
                                    title="Cancel"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <h2 className="line-clamp-1 text-[15px] font-semibold tracking-tight text-foreground/92">{meeting.title}</h2>
                                  <button
                                    type="button"
                                    onClick={(e) => startEditingTitle(e, meeting.id, meeting.title)}
                                    className="opacity-0 group-hover:opacity-60 hover:!opacity-100 transition-opacity p-0.5 text-muted-foreground hover:text-primary shrink-0"
                                    title="Rename meeting"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                              <CloudStatus meeting={meeting} />
                              <Badge variant="outline" className="rounded-full">{meeting.platform || 'Unknown'}</Badge>
                              {meeting.meetingType && meeting.meetingType !== 'general' && (
                                <MeetingTypeBadge type={meeting.meetingType} />
                              )}
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground/88">
                              <span>{new Date(meeting.startedAt ?? meeting.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              <span>{formatDuration(meeting.durationSeconds)}</span>
                              <span>{meeting.segments.length} segments</span>
                              <span>{findRelatedMOMs(meeting, generatedMOMs).length} MOMs</span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={(event) => { event.stopPropagation(); toggleExpanded(meeting.id) }}
                              title="Toggle summary details"
                              className={`transition-transform ${expandedIds.includes(meeting.id) ? 'rotate-180' : ''}`}
                            >
                              <ChevronDown className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={(event) => { event.stopPropagation(); deleteMeeting(meeting.id) }}
                              title="Delete meeting"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap gap-1.5 pl-3">
                          {meeting.speakers.map(speaker => (
                            <Badge key={speaker} variant="secondary" className="gap-1.5 rounded-full">
                              <Users className="h-3 w-3" />
                              {speaker}
                            </Badge>
                          ))}
                        </div>

                        <div className="mt-2.5 grid gap-3 pl-3 md:grid-cols-[minmax(0,1fr)_12rem]">
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Preview</div>
                            <p className="mt-1 line-clamp-2 text-sm leading-6 text-foreground/86">{getMeetingPreview(meeting)}</p>
                          </div>
                          <div className="flex items-end justify-between gap-3 md:block">
                            <div className="grid gap-1 text-[11px] text-muted-foreground/88">
                              <div>{meeting.notes?.length ?? 0} notes</div>
                              <div>{meeting.summary ? 'Summary ready' : 'No summary'}</div>
                            </div>
                            {meeting.summary && (
                              <button
                                type="button"
                                onClick={(event) => { event.stopPropagation(); toggleExpanded(meeting.id) }}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary transition hover:text-primary/80"
                              >
                                {expandedIds.includes(meeting.id) ? 'Hide details' : 'Show details'}
                                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expandedIds.includes(meeting.id) ? 'rotate-180' : ''}`} />
                              </button>
                            )}
                          </div>
                        </div>

                        <AnimatePresence initial={false}>
                          {meeting.summary && expandedIds.includes(meeting.id) && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.22, ease: 'easeOut' }}
                              className="overflow-hidden"
                              onClick={event => event.stopPropagation()}
                            >
                              <div className="mt-3 grid gap-2 pl-3 md:grid-cols-2 xl:grid-cols-4">
                                <SummaryMini title="Key discussion" items={meeting.summary.keyDiscussion} />
                                <SummaryMini title="Decisions" items={meeting.summary.decisions} />
                                <SummaryMini title="Blockers" items={meeting.summary.blockers} />
                                <SummaryMini title="Next steps" items={meeting.summary.nextSteps} />
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </ScrollArea>
      )}

      {view === 'threads' && (
        <ThreadsWorkspace onOpenMeeting={setSelectedId} />
      )}
    </div>
  )
}

function MeetingDetail({ meeting, onBack }: { meeting: MeetingRecord; onBack: () => void }) {
  const transcriptText = meeting.transcriptText || formatMeetingRecord(meeting)
  const generatedMOMs = useMOMArchiveStore(s => s.moms)
  const relatedMOMs = findRelatedMOMs(meeting, generatedMOMs)
  const [chatOpen, setChatOpen] = useState(false)
  const [selectedMOM, setSelectedMOM] = useState<GeneratedMOMRecord | null>(null)
  const [summaryWidth, setSummaryWidth] = useState(300)
  const [aiWidth, setAiWidth] = useState(380)

  const startSummaryResize = (event: MouseEvent<HTMLDivElement>) => {
    startHorizontalResize(event, summaryWidth, value => setSummaryWidth(clamp(value, 240, 520)), 1)
  }

  const startAiResize = (event: MouseEvent<HTMLDivElement>) => {
    startHorizontalResize(event, aiWidth, value => setAiWidth(clamp(value, 320, 620)), -1)
  }

  const handleOpenJoinLink = async (url: string) => {
    try {
      const { open: openUrl } = await import('@tauri-apps/plugin-shell')
      await openUrl(url)
    } catch (err) {
      console.error('Failed to open join link in browser:', err)
      window.open(url, '_blank')
    }
  }

  return (
    <div className="page-shell flex h-full min-h-0 flex-col">
      {/* Sticky header */}
      <header className="glass sticky top-0 z-20 flex shrink-0 items-center justify-between gap-3 border-b border-border/50 px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} className="h-8 w-8 shrink-0">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-bold text-foreground/90">{meeting.title}</h1>
              <CloudStatus meeting={meeting} />
              <Badge variant="outline" className="rounded-full text-[10px]">{meeting.platform || 'Unknown'}</Badge>
              {meeting.zohoMeetingJoinLink && (
                <button
                  onClick={() => handleOpenJoinLink(meeting.zohoMeetingJoinLink!)}
                  className="inline-flex items-center gap-1 rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 transition-all cursor-pointer shadow-soft"
                  title="Open Zoho Meeting Join Link"
                >
                  <Video className="h-3 w-3" />
                  Join Zoho Meeting
                </button>
              )}
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground/70">
              {new Date(meeting.startedAt ?? meeting.createdAt).toLocaleString()} · {formatDuration(meeting.durationSeconds)}
            </p>
          </div>
        </div>
        <Button
          variant={chatOpen ? 'default' : 'outline'}
          size="sm"
          onClick={() => setChatOpen(v => !v)}
          className="shrink-0 gap-1.5"
        >
          <Bot className="h-3.5 w-3.5" />
          {chatOpen ? 'Close AI' : 'Ask AI'}
        </Button>
      </header>

      <div
        className="grid min-h-0 flex-1 gap-0 overflow-hidden p-4"
        style={{
          gridTemplateColumns: chatOpen
            ? `${summaryWidth}px 10px minmax(360px, 1fr) 10px ${aiWidth}px`
            : `${summaryWidth}px 10px minmax(360px, 1fr)`,
        }}
      >

        {/* Left panel — summary + MOMs */}
        <div className="premium-glass flex min-h-0 flex-col overflow-hidden rounded-[1.4rem]">
          <div className="shrink-0 border-b border-border/50 px-4 py-3">
            <h2 className="text-sm font-semibold">Meeting Summary</h2>
          </div>
          <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-2 p-3">
            {meeting.summary ? (
              <>
                <SummarySection title="Key Discussion" items={meeting.summary.keyDiscussion} accent="border-l-blue-500" />
                <SummarySection title="Decisions" items={meeting.summary.decisions} accent="border-l-emerald-500" />
                <SummarySection title="Blockers" items={meeting.summary.blockers} accent="border-l-red-500" />
                <SummarySection title="Next Steps" items={meeting.summary.nextSteps} accent="border-l-amber-500" />
              </>
            ) : (
              <p className="py-6 text-center text-xs text-muted-foreground">No summary saved for this meeting.</p>
            )}

            {relatedMOMs.length > 0 && (
              <>
                <div className="pb-1 pt-3">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">Generated MOMs</span>
                </div>
                {relatedMOMs.map(record => (
                  <button
                    key={record.id}
                    type="button"
                    onClick={() => setSelectedMOM(record)}
                    className="group w-full rounded-xl border border-border/50 bg-card/50 px-3 py-2.5 text-left transition-all hover:border-primary/30 hover:bg-card hover:shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="line-clamp-1 text-[13px] font-medium">{record.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40 opacity-0 transition-opacity group-hover:opacity-100" />
                    </div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                      {new Date(record.createdAt).toLocaleDateString()} · {record.mom.action_items?.length ?? 0} actions
                    </div>
                  </button>
                ))}
              </>
            )}
          </div>
          </ScrollArea>
        </div>

        {/* Right panel — transcript with search */}
        <ResizeHandle label="Resize summary" onPointerDown={startSummaryResize} />

        <TranscriptDetailView meeting={meeting} transcriptText={transcriptText} />

        {/* AI chat panel */}
        {chatOpen && (
          <>
            <ResizeHandle label="Resize AI panel" onPointerDown={startAiResize} />
            <AIChatPanel meeting={meeting} transcriptText={transcriptText} onClose={() => setChatOpen(false)} />
          </>
        )}
      </div>

      {/* MOM modal */}
      {selectedMOM && <MOMDetailModal record={selectedMOM} onClose={() => setSelectedMOM(null)} />}
    </div>
  )
}

function ResizeHandle({ label, onPointerDown }: { label: string; onPointerDown: (event: MouseEvent<HTMLDivElement>) => void }) {
  return (
    <div
      role="separator"
      aria-label={label}
      title={label}
      onMouseDown={onPointerDown}
      className="group flex cursor-col-resize items-stretch justify-center px-1"
    >
      <div className="h-full w-px rounded-full bg-border/50 transition-colors group-hover:bg-primary/70" />
    </div>
  )
}

function startHorizontalResize(
  event: MouseEvent<HTMLDivElement>,
  startWidth: number,
  onResize: (width: number) => void,
  direction: 1 | -1
) {
  event.preventDefault()
  const startX = event.clientX
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'

  const handleMove = (moveEvent: globalThis.MouseEvent) => {
    onResize(startWidth + (moveEvent.clientX - startX) * direction)
  }

  const handleUp = () => {
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    window.removeEventListener('mousemove', handleMove)
    window.removeEventListener('mouseup', handleUp)
  }

  window.addEventListener('mousemove', handleMove)
  window.addEventListener('mouseup', handleUp)
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function groupMeetingsByDate(meetings: MeetingRecord[]): { dateKey: string; dateLabel: string; items: MeetingRecord[] }[] {
  const groups = new Map<string, MeetingRecord[]>()
  for (const meeting of meetings) {
    const d = new Date(meeting.startedAt ?? meeting.createdAt)
    const key = d.toLocaleDateString('en-CA') // YYYY-MM-DD for lexical sort
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(meeting)
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, items]) => ({
      dateKey,
      dateLabel: formatDateLabel(new Date(dateKey)),
      items,
    }))
}

function formatDateLabel(date: Date): string {
  const now = new Date()
  const diff = Math.floor((now.getTime() - date.getTime()) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return date.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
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

const MEETING_TYPE_LABELS: Record<string, string> = {
  requirement_gathering: 'BA Mode',
  sprint_review: 'Sprint',
  client_review: 'Client',
  internal_standup: 'Standup',
}

const MEETING_TYPE_COLORS: Record<string, string> = {
  requirement_gathering: 'bg-violet-500/15 text-violet-400 border-violet-500/25',
  sprint_review: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  client_review: 'bg-blue-500/15 text-blue-400 border-blue-500/25',
  internal_standup: 'bg-amber-500/15 text-amber-400 border-amber-500/25',
}

function MeetingTypeBadge({ type }: { type: MeetingType }) {
  const label = MEETING_TYPE_LABELS[type] ?? type
  const colorClass = MEETING_TYPE_COLORS[type] ?? 'bg-muted/50 text-muted-foreground border-border/50'
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${colorClass}`}>
      {label}
    </span>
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
    <div className="surface-subtle rounded-[1.1rem] px-3 py-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{title}</div>
      <p className="mt-1 line-clamp-3 text-[13px] leading-5 text-foreground/84">{items[0] || 'None detected.'}</p>
    </div>
  )
}

function SummarySection({ title, items, accent }: { title: string; items: string[]; accent: string }) {
  const [open, setOpen] = useState(true)
  return (
    <div className={`overflow-hidden rounded-xl border border-border/60 border-l-[3px] ${accent}`}>
      <button
        type="button"
        className="flex w-full items-center justify-between px-3 py-2.5 transition-colors hover:bg-muted/30"
        onClick={() => setOpen(v => !v)}
      >
        <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">{title}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <ul className="space-y-1 px-3 pb-3 pt-1">
              {items.length === 0
                ? <li className="text-xs text-muted-foreground">None recorded.</li>
                : items.map((item, i) => (
                    <li key={i} className="flex gap-2 text-[13px] leading-5 text-foreground/80">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-40" />
                      {item}
                    </li>
                  ))
              }
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function highlightText(text: string, query: string) {
  if (!query.trim()) return text
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'))
  return parts.map((part, i) =>
    part.toLowerCase() === query.toLowerCase()
      ? <mark key={i} className="rounded-sm bg-amber-400/30">{part}</mark>
      : part
  )
}

function TranscriptBubble({ segment, highlight }: { segment: MeetingRecord['segments'][number]; highlight: string }) {
  return (
    <div className="group flex items-end gap-2.5">
      <div
        className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-soft"
        style={{ background: segment.speakerColor || '#6366f1' }}
      >
        {segment.speakerName.slice(0, 1).toUpperCase()}
      </div>
      <div className="flex max-w-[90%] flex-col gap-1">
        <div className="flex items-center gap-2 px-1">
          <span className="text-[11px] font-semibold" style={{ color: segment.speakerColor || '#6366f1' }}>
            {segment.speakerName}
          </span>
          <span className="font-mono text-[10px] text-muted-foreground/55">
            {new Date(segment.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
        <div className="rounded-2xl rounded-bl-md bg-card/70 px-3 py-2 transition-colors group-hover:bg-card/90">
          <p className="text-[13px] leading-5 text-foreground/85">{highlightText(segment.text, highlight)}</p>
        </div>
      </div>
    </div>
  )
}

function TranscriptDetailView({ meeting, transcriptText }: { meeting: MeetingRecord; transcriptText: string }) {
  const [search, setSearch] = useState('')
  const segments = meeting.segments
  const filteredSegments = useMemo(() => {
    if (!search.trim()) return segments
    const q = search.toLowerCase()
    return segments.filter(s => s.speakerName.toLowerCase().includes(q) || s.text.toLowerCase().includes(q))
  }, [segments, search])

  return (
    <div className="premium-glass flex min-h-0 flex-col overflow-hidden rounded-[1.4rem]">
      <div className="shrink-0 border-b border-border/50 px-4 py-3">
        <label className="surface-subtle flex h-8 items-center gap-2 rounded-lg px-3 text-xs">
          <Search className="h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search transcript…"
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')}>
              <X className="h-3.5 w-3.5 text-muted-foreground transition-colors hover:text-foreground" />
            </button>
          )}
        </label>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="p-4">
          {segments.length > 0 ? (
            <div className="space-y-3">
              {filteredSegments.length === 0
                ? <p className="py-6 text-center text-xs text-muted-foreground">No matching segments.</p>
                : filteredSegments.map(segment => (
                    <TranscriptBubble key={segment.id} segment={segment} highlight={search} />
                  ))
              }
            </div>
          ) : (
            <pre className="whitespace-pre-wrap font-mono text-[12px] leading-5 text-foreground/80">
              {transcriptText || 'No transcript available.'}
            </pre>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

interface ChartData {
  chart_type: 'bar' | 'donut'
  title: string
  labels: string[]
  values: number[]
}

type AiMode = 'chat' | 'live'

function AIChatPanel({ meeting, transcriptText, onClose }: { meeting: MeetingRecord; transcriptText: string; onClose: () => void }) {
  const [mode, setMode] = useState<AiMode>('chat')

  return (
    <div className="premium-glass flex min-h-0 flex-col overflow-hidden rounded-[1.4rem]">
      <div className="flex shrink-0 items-center justify-between border-b border-border/50 px-4 py-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">Ask AI</h2>
        </div>
        <div className="flex items-center gap-2">
          <div className="surface-subtle flex rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setMode('chat')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${mode === 'chat' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${mode === 'live' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Live Voice
            </button>
          </div>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {mode === 'chat'
        ? <MeetingTextChatPane meeting={meeting} />
        : <MeetingLiveVoicePane meeting={meeting} transcriptText={transcriptText} />
      }
    </div>
  )
}

function MeetingTextChatPane({ meeting }: { meeting: MeetingRecord }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const sendMessage = async () => {
    const text = input.trim()
    if (!text || isStreaming) return
    setInput('')
    inputRef.current?.focus()

    const history: ChatMessage[] = [...messages, { role: 'user', content: text }]
    setMessages([...history, { role: 'assistant', content: '' }])
    setIsStreaming(true)

    const prompt = history.map(m => `${m.role === 'user' ? 'Human' : 'Assistant'}: ${m.content}`).join('\n\n')

    // Context Retrieval: Run local RAG over meeting.segments
    const relevantSegments = retrieveRelevantSegments(meeting.segments || [], text, 25)
    const formattedSegments = formatSegmentsForAi(relevantSegments)
    const wasTruncated = (meeting.segments || []).length > relevantSegments.length

    // Construct meeting summary if present
    const summaryParts: string[] = []
    if (meeting.summary) {
      if (meeting.summary.keyDiscussion?.length) summaryParts.push(`Key Discussions:\n- ${meeting.summary.keyDiscussion.join('\n- ')}`)
      if (meeting.summary.decisions?.length) summaryParts.push(`Decisions:\n- ${meeting.summary.decisions.join('\n- ')}`)
      if (meeting.summary.blockers?.length) summaryParts.push(`Blockers:\n- ${meeting.summary.blockers.join('\n- ')}`)
      if (meeting.summary.nextSteps?.length) summaryParts.push(`Next Steps:\n- ${meeting.summary.nextSteps.join('\n- ')}`)
    }
    const summaryContext = summaryParts.length > 0
      ? `MEETING SUMMARY:\n${summaryParts.join('\n\n')}\n\n`
      : ''

    const systemInstruction = [
      'You are FI MOM meeting assistant.',
      'Answer using ONLY the transcript segments and meeting metadata provided below.',
      'Be concise, accurate, and specific. Cite speaker names and timestamps when relevant.',
      'If the answer is not present in the segments, say: This was not discussed in the meeting.',
      'Do not infer decisions, owners, deadlines, or facts not explicitly present.',
      '',
      `Meeting: ${meeting.title}`,
      `Date: ${new Date(meeting.startedAt ?? meeting.createdAt).toLocaleString()}`,
      `Participants: ${meeting.speakers.join(', ') || 'Unknown'}`,
      '',
      summaryContext,
      'MEETING TRANSCRIPT EXCERPTS:',
      '---',
      wasTruncated ? '[Showing relevant excerpts of transcript only]' : '',
      formattedSegments,
      '---',
    ].filter(Boolean).join('\n')

    try {
      await streamLLM(prompt, { systemInstruction, temperature: 0.4, maxOutputTokens: 1024, providerOverride: 'gemini' }, delta => {
        setMessages(prev => {
          const updated = [...prev]
          updated[updated.length - 1] = {
            role: 'assistant',
            content: (updated[updated.length - 1].content ?? '') + delta,
          }
          return updated
        })
      })
    } catch (err) {
      setMessages(prev => {
        const updated = [...prev]
        updated[updated.length - 1] = {
          role: 'assistant',
          content: err instanceof Error ? `Error: ${err.message}` : 'Something went wrong.',
        }
        return updated
      })
    } finally {
      setIsStreaming(false)
    }
  }

  return (
    <>
      <ScrollArea className="min-h-0 flex-1">
        <div className="p-3">
        {messages.length === 0 ? (
          <div className="flex min-h-[22rem] flex-col items-center justify-center gap-2 text-center">
            <Bot className="h-8 w-8 text-muted-foreground/40" />
            <p className="text-xs text-muted-foreground/70">
              Ask anything about this meeting.<br />
              AI answers only from the saved transcript.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-[13px] leading-5 ${
                  msg.role === 'user'
                    ? 'rounded-br-sm bg-primary text-primary-foreground'
                    : 'rounded-bl-sm bg-card/80 text-foreground/85'
                }`}>
                  {msg.content || <span className="text-[12px] text-muted-foreground/50">Thinking…</span>}
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        )}
        </div>
      </ScrollArea>
      <div className="shrink-0 border-t border-border/50 p-3">
        {!isLLMConfigured() ? (
          <p className="py-1 text-center text-xs text-muted-foreground">Configure an AI provider in Settings.</p>
        ) : (
          <div className="flex gap-2">
            <input
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() }
              }}
              placeholder="Ask about this meeting…"
              className="min-w-0 flex-1 rounded-xl border border-border/50 bg-card/60 px-3 py-2 text-[13px] outline-none focus:border-primary/50 disabled:opacity-50"
              disabled={isStreaming}
            />
            <Button
              size="icon"
              onClick={sendMessage}
              disabled={!input.trim() || isStreaming}
              className="h-9 w-9 shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>
    </>
  )
}

interface LiveTranscriptMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

function MeetingLiveVoicePane({ meeting, transcriptText }: { meeting: MeetingRecord; transcriptText: string }) {
  const geminiApiKey = useSettingsStore(s => s.geminiApiKey)
  const geminiLiveModel = useSettingsStore(s => s.geminiLiveModel)
  const allMOMs = useMOMArchiveStore(s => s.moms)
  const relatedMOMs = useMemo(() => findRelatedMOMs(meeting, allMOMs), [meeting, allMOMs])
  const [messages, setMessages] = useState<LiveTranscriptMessage[]>([])
  const [activeChart, setActiveChart] = useState<ChartData | null>(null)
  const [userDraft, setUserDraft] = useState('')
  const [assistantDraft, setAssistantDraft] = useState('')
  const [status, setStatus] = useState('Ready to start a Gemini Live voice session.')
  const [error, setError] = useState('')
  const [isConnecting, setIsConnecting] = useState(false)
  const [isConnected, setIsConnected] = useState(false)
  const [inputLevel, setInputLevel] = useState(0)
  const sessionRef = useRef<Session | null>(null)
  const micStreamRef = useRef<MediaStream | null>(null)
  const captureContextRef = useRef<AudioContext | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const captureSourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const captureSinkRef = useRef<GainNode | null>(null)
  const playbackContextRef = useRef<AudioContext | null>(null)
  const playbackCursorRef = useRef(0)
  const playbackSourcesRef = useRef<AudioBufferSourceNode[]>([])
  const scrollRef = useRef<HTMLDivElement>(null)
  const userDraftRef = useRef('')
  const assistantDraftRef = useRef('')
  const lastLevelUpdateRef = useRef(0)

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [assistantDraft, messages, userDraft])

  const stopPlayback = () => {
    playbackSourcesRef.current.forEach(source => {
      try {
        source.stop()
      } catch {
        // Ignore stop errors for already-finished chunks.
      }
      source.disconnect()
    })
    playbackSourcesRef.current = []
    const playbackContext = playbackContextRef.current
    if (playbackContext) playbackCursorRef.current = playbackContext.currentTime
  }

  const finalizeDrafts = () => {
    const nextMessages: LiveTranscriptMessage[] = []
    if (userDraftRef.current.trim()) {
      nextMessages.push({ id: crypto.randomUUID(), role: 'user', content: userDraftRef.current.trim() })
    }
    if (assistantDraftRef.current.trim()) {
      nextMessages.push({ id: crypto.randomUUID(), role: 'assistant', content: assistantDraftRef.current.trim() })
    }
    if (nextMessages.length > 0) {
      setMessages(current => [...current, ...nextMessages])
    }
    userDraftRef.current = ''
    assistantDraftRef.current = ''
    setUserDraft('')
    setAssistantDraft('')
  }

  const cleanupLiveSession = async () => {
    const session = sessionRef.current
    sessionRef.current = null  // null first so onaudioprocess stops immediately
    if (session) {
      try { session.sendRealtimeInput({ audioStreamEnd: true }) } catch { /* ignore */ }
      try { session.close() } catch { /* ignore — may already be closing */ }
    }

    processorRef.current?.disconnect()
    processorRef.current = null
    captureSourceRef.current?.disconnect()
    captureSourceRef.current = null
    captureSinkRef.current?.disconnect()
    captureSinkRef.current = null

    micStreamRef.current?.getTracks().forEach(track => track.stop())
    micStreamRef.current = null

    stopPlayback()

    const captureContext = captureContextRef.current
    captureContextRef.current = null
    if (captureContext && captureContext.state !== 'closed') {
      await captureContext.close().catch(() => undefined)
    }

    const playbackContext = playbackContextRef.current
    playbackContextRef.current = null
    if (playbackContext && playbackContext.state !== 'closed') {
      await playbackContext.close().catch(() => undefined)
    }

    setIsConnected(false)
    setIsConnecting(false)
    setInputLevel(0)
  }

  useEffect(() => {
    return () => {
      void cleanupLiveSession()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleServerMessage = (message: LiveServerMessage) => {
    const serverContent = message.serverContent
    if (!serverContent) return

    if (serverContent.interrupted) {
      stopPlayback()
      assistantDraftRef.current = ''
      setAssistantDraft('')
      setStatus('Response interrupted. Listening for your next question...')
    }

    if (serverContent.inputTranscription?.text) {
      const chunk = serverContent.inputTranscription.text!
      userDraftRef.current = userDraftRef.current + chunk
      setUserDraft(userDraftRef.current)
      setStatus('Listening...')
    }

    if (serverContent.outputTranscription?.text) {
      const chunk = serverContent.outputTranscription.text!
      assistantDraftRef.current = assistantDraftRef.current + chunk
      setAssistantDraft(assistantDraftRef.current)
      setStatus('Gemini is speaking...')
    }

    for (const part of serverContent.modelTurn?.parts ?? []) {
      if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
        queuePlaybackChunk(part.inlineData.data)
      }
      if (part.text && !serverContent.outputTranscription?.text) {
        setAssistantDraft(current => `${current}${part.text}`.trim())
      }
    }

    if (serverContent.waitingForInput) {
      setStatus('Waiting for you to speak...')
    }

    if (serverContent.turnComplete) {
      tryAutoChart(`${userDraftRef.current} ${assistantDraftRef.current}`)
      finalizeDrafts()
      setStatus('Waiting for your next question...')
    }
  }

  const tryAutoChart = (text: string) => {
    const t = text.toLowerCase()
    const wantsChart = t.includes('chart') || t.includes('visual') || t.includes('graph') || t.includes('show you') || t.includes('here is') || t.includes("here's")
    if (!wantsChart) return

    const speakerMap: Record<string, number> = {}
    for (const seg of meeting.segments) {
      speakerMap[seg.speakerName] = (speakerMap[seg.speakerName] || 0) + 1
    }
    const mom = relatedMOMs[0]?.mom
    const ownerMap: Record<string, number> = {}
    const priorityMap: Record<string, number> = {}
    for (const item of mom?.action_items ?? []) {
      if (item.owner) ownerMap[item.owner] = (ownerMap[item.owner] || 0) + 1
      if (item.priority) priorityMap[item.priority] = (priorityMap[item.priority] || 0) + 1
    }

    const isSpeaker = t.includes('spoke') || t.includes('segment') || t.includes('speak') || t.includes('participant') || t.includes('most')
    const isAction = t.includes('action') || t.includes('task') || t.includes('assign') || t.includes('owner')
    const isPriority = t.includes('priority') || t.includes('high') || t.includes('medium') || t.includes('low') || t.includes('critical')

    if (isSpeaker && Object.keys(speakerMap).length > 0) {
      const sorted = Object.entries(speakerMap).sort(([, a], [, b]) => b - a).slice(0, 8)
      setActiveChart({ chart_type: 'bar', title: 'Speaker Participation', labels: sorted.map(([n]) => n), values: sorted.map(([, c]) => c) })
    } else if (isPriority && Object.keys(priorityMap).length > 0) {
      const entries = Object.entries(priorityMap)
      setActiveChart({ chart_type: 'donut', title: 'Action Items by Priority', labels: entries.map(([p]) => p), values: entries.map(([, c]) => c) })
    } else if (isAction && Object.keys(ownerMap).length > 0) {
      const sorted = Object.entries(ownerMap).sort(([, a], [, b]) => b - a)
      setActiveChart({ chart_type: 'bar', title: 'Action Items by Owner', labels: sorted.map(([n]) => n), values: sorted.map(([, c]) => c) })
    } else if (Object.keys(speakerMap).length > 0) {
      const sorted = Object.entries(speakerMap).sort(([, a], [, b]) => b - a).slice(0, 8)
      setActiveChart({ chart_type: 'bar', title: 'Speaker Participation', labels: sorted.map(([n]) => n), values: sorted.map(([, c]) => c) })
    }
  }

  const queuePlaybackChunk = (base64Audio: string) => {
    const playbackContext = playbackContextRef.current
    if (!playbackContext) return

    const samples = decodePcm16(base64Audio)
    if (samples.length === 0) return

    const buffer = playbackContext.createBuffer(1, samples.length, 24000)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i += 1) {
      channel[i] = samples[i] / 32768
    }

    const source = playbackContext.createBufferSource()
    source.buffer = buffer
    source.connect(playbackContext.destination)

    const startAt = Math.max(playbackContext.currentTime + 0.02, playbackCursorRef.current)
    source.start(startAt)
    playbackCursorRef.current = startAt + buffer.duration
    playbackSourcesRef.current.push(source)
    source.onended = () => {
      playbackSourcesRef.current = playbackSourcesRef.current.filter(item => item !== source)
      source.disconnect()
    }
  }

  const handleConnect = async () => {
    if (!geminiApiKey.trim()) {
      setError('Add a Gemini API key in Settings to use Live Voice.')
      return
    }

    setError('')
    setStatus('Requesting microphone access...')
    setIsConnecting(true)

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      micStreamRef.current = stream

      const playbackContext = new AudioContext()
      playbackContextRef.current = playbackContext
      await playbackContext.resume()

      const ai = new GoogleGenAI({ apiKey: geminiApiKey })
      const session = await ai.live.connect({
        model: geminiLiveModel,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          temperature: 0.3,
          maxOutputTokens: 1024,
          systemInstruction: buildMeetingLiveSystemInstruction(meeting, transcriptText, relatedMOMs),
        },
        callbacks: {
          onopen: () => {
            setStatus('Connected. Ask about this meeting with your voice.')
          },
          onmessage: handleServerMessage,
          onerror: event => {
            sessionRef.current = null  // stop processor sends before cleanup
            setError(event.message || 'Gemini Live failed.')
            void cleanupLiveSession()
          },
          onclose: event => {
            sessionRef.current = null  // stop processor sends before cleanup
            setStatus(event.reason || 'Gemini Live disconnected.')
            setIsConnected(false)
            void cleanupLiveSession()
          },
        },
      })
      sessionRef.current = session

      const captureContext = new AudioContext()
      captureContextRef.current = captureContext
      await captureContext.resume()

      const source = captureContext.createMediaStreamSource(stream)
      const processor = captureContext.createScriptProcessor(2048, 1, 1)
      const sink = captureContext.createGain()
      sink.gain.value = 0

      processor.onaudioprocess = event => {
        const liveSession = sessionRef.current
        if (!liveSession) return

        const samples = event.inputBuffer.getChannelData(0)
        const now = performance.now()
        if (now - lastLevelUpdateRef.current > 80) {
          lastLevelUpdateRef.current = now
          setInputLevel(calculateRms(samples))
        }

        const pcmBase64 = encodeAudioChunk(samples, captureContext.sampleRate)
        if (!pcmBase64) return

        liveSession.sendRealtimeInput({
          audio: {
            data: pcmBase64,
            mimeType: 'audio/pcm;rate=16000',
          },
        })
      }

      source.connect(processor)
      processor.connect(sink)
      sink.connect(captureContext.destination)

      captureSourceRef.current = source
      processorRef.current = processor
      captureSinkRef.current = sink

      setIsConnected(true)
      setStatus('Listening...')
    } catch (err) {
      await cleanupLiveSession()
      setError(err instanceof Error ? err.message : 'Could not start Gemini Live voice.')
      setStatus('Voice session could not start.')
    } finally {
      setIsConnecting(false)
    }
  }

  const handleDisconnect = async () => {
    setStatus('Disconnecting...')
    finalizeDrafts()
    await cleanupLiveSession()
    setStatus('Voice session ended.')
  }

  return (
    <>
      <div className="border-b border-border/50 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="rounded-full">{geminiLiveModel || 'Gemini Live'}</Badge>
          <Badge variant="secondary" className="gap-1 rounded-full">
            <Volume2 className="h-3 w-3" />
            24 kHz audio out
          </Badge>
          <Badge variant="outline" className="rounded-full">16 kHz low-latency input</Badge>
          <Badge variant={isConnected ? 'default' : 'outline'} className="rounded-full">
            {isConnected ? 'Connected' : 'Disconnected'}
          </Badge>
          {isConnected && (
            <span className={`flex items-center gap-1 text-[10px] font-medium ${userDraft ? 'text-emerald-400' : 'text-muted-foreground/50'}`}>
              <span className={`h-1.5 w-1.5 rounded-full bg-current ${userDraft ? 'animate-pulse' : ''}`} />
              {userDraft ? 'Speaking' : 'Idle'}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{status}</p>
        {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      </div>

      <ScrollArea className="min-h-0 flex-1">
      <div className="p-3">
        {messages.length === 0 && !userDraft && !assistantDraft ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <LiveVoiceWave
              active={isConnected}
              speaking={Boolean(userDraft || assistantDraft)}
              level={inputLevel}
              mode={assistantDraft ? 'assistant' : userDraft ? 'user' : 'idle'}
            />
            <p className="text-xs font-medium text-muted-foreground/70">
              {isConnected ? 'Ask your question aloud…' : 'Start a voice session to ask questions about this meeting'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-center py-2">
              <LiveVoiceWave
                active={isConnected}
                speaking={Boolean(userDraft || assistantDraft)}
                level={inputLevel}
                mode={assistantDraft ? 'assistant' : userDraft ? 'user' : 'idle'}
              />
            </div>
            {messages.map(message => (
              <LiveVoiceBubble key={message.id} role={message.role} content={message.content} />
            ))}
            {userDraft && <LiveVoiceBubble role="user" content={userDraft} draft />}
            {assistantDraft && <LiveVoiceBubble role="assistant" content={assistantDraft} draft />}
            <AnimatePresence>
              {activeChart && (
                <motion.div
                  key={`${activeChart.chart_type}-${activeChart.title}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                >
                  <MeetingChart data={activeChart} onClose={() => setActiveChart(null)} />
                </motion.div>
              )}
            </AnimatePresence>
            <div ref={scrollRef} />
          </div>
        )}
      </div>
      </ScrollArea>

      <div className="shrink-0 border-t border-border/50 p-3">
        <div className="flex items-center gap-2">
          <Button
            onClick={isConnected ? () => void handleDisconnect() : () => void handleConnect()}
            disabled={isConnecting}
            className="flex-1"
          >
            {isConnecting
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : isConnected
                ? <MicOff className="h-4 w-4" />
                : <Mic className="h-4 w-4" />
            }
            {isConnecting ? 'Connecting...' : isConnected ? 'Stop Voice Session' : 'Start Voice Session'}
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Headphones are recommended so Gemini does not hear its own audio output.
        </p>
      </div>
    </>
  )
}

function LiveVoiceBubble({ role, content, draft = false }: { role: LiveTranscriptMessage['role']; content: string; draft?: boolean }) {
  return (
    <div className={`flex ${role === 'user' ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-[13px] leading-5 ${
        role === 'user'
          ? 'rounded-br-sm bg-primary text-primary-foreground'
          : 'rounded-bl-sm bg-card/80 text-foreground/85'
      } ${draft ? 'opacity-80' : ''}`}>
        {content}
      </div>
    </div>
  )
}

function LiveVoiceWave({
  active,
  speaking,
  level,
  mode,
}: {
  active: boolean
  speaking: boolean
  level: number
  mode: 'user' | 'assistant' | 'idle'
}) {
  const bars = [0.42, 0.7, 0.95, 0.58, 0.84, 0.5, 0.76]
  const scale = active ? Math.max(level, speaking ? 0.35 : 0.14) : 0.08
  const label = !active ? 'Voice idle' : mode === 'assistant' ? 'AI speaking' : mode === 'user' ? 'Listening' : 'Ready'

  return (
    <div className={`live-voice-orb ${active ? 'is-active' : ''} ${mode === 'assistant' ? 'is-assistant' : ''}`}>
      <div className="live-voice-orb__ring" />
      <div className="live-voice-orb__bars" aria-label={label}>
        {bars.map((height, index) => (
          <span
            key={index}
            style={{
              height: `${18 + height * scale * 58}px`,
              animationDelay: `${index * 80}ms`,
            }}
          />
        ))}
      </div>
      <div className="mt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
    </div>
  )
}

const CHART_COLORS = ['#6366f1', '#8b5cf6', '#a78bfa', '#818cf8', '#4f46e5', '#7c3aed', '#c4b5fd', '#9333ea']

function SvgBarChart({ labels, values }: { labels: string[]; values: number[] }) {
  const max = Math.max(...values, 1)
  const BAR_W = Math.min(36, Math.max(18, Math.floor(240 / labels.length) - 8))
  const GAP = 6
  const HEIGHT = 90
  const W = labels.length * (BAR_W + GAP)

  return (
    <svg viewBox={`0 0 ${W} ${HEIGHT + 28}`} className="w-full" preserveAspectRatio="xMidYMid meet">
      {values.map((v, i) => {
        const barH = Math.max(3, (v / max) * HEIGHT)
        const x = i * (BAR_W + GAP)
        const label = labels[i].length > 7 ? `${labels[i].slice(0, 6)}…` : labels[i]
        return (
          <g key={i}>
            <rect x={x} y={HEIGHT - barH} width={BAR_W} height={barH} rx={3} fill={CHART_COLORS[i % CHART_COLORS.length]} opacity={0.88} />
            <text x={x + BAR_W / 2} y={HEIGHT - barH - 4} textAnchor="middle" fontSize={8} fill="rgba(255,255,255,0.65)">{v}</text>
            <text x={x + BAR_W / 2} y={HEIGHT + 14} textAnchor="middle" fontSize={8} fill="rgba(255,255,255,0.45)">{label}</text>
          </g>
        )
      })}
    </svg>
  )
}

function SvgDonutChart({ labels, values }: { labels: string[]; values: number[] }) {
  const total = values.reduce((a, b) => a + b, 0) || 1
  const cx = 60, cy = 60, r = 48, ir = 28
  let angle = -Math.PI / 2

  const slices = values.map((v, i) => {
    const start = angle
    const sweep = (v / total) * 2 * Math.PI
    angle += sweep
    const end = angle
    const lg = sweep > Math.PI ? 1 : 0
    const x1 = cx + r * Math.cos(start), y1 = cy + r * Math.sin(start)
    const x2 = cx + r * Math.cos(end), y2 = cy + r * Math.sin(end)
    const ix1 = cx + ir * Math.cos(end), iy1 = cy + ir * Math.sin(end)
    const ix2 = cx + ir * Math.cos(start), iy2 = cy + ir * Math.sin(start)
    return {
      d: `M${x1} ${y1} A${r} ${r} 0 ${lg} 1 ${x2} ${y2} L${ix1} ${iy1} A${ir} ${ir} 0 ${lg} 0 ${ix2} ${iy2}Z`,
      color: CHART_COLORS[i % CHART_COLORS.length],
      pct: Math.round((v / total) * 100),
    }
  })

  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 120 120" style={{ width: 100, height: 100, flexShrink: 0 }}>
        {slices.map((s, i) => <path key={i} d={s.d} fill={s.color} opacity={0.88} />)}
        <circle cx={cx} cy={cy} r={ir - 1} fill="#0f0f1a" opacity={0.85} />
        <text x={cx} y={cy + 4} textAnchor="middle" fontSize={10} fill="rgba(255,255,255,0.7)" fontWeight="600">{total}</text>
      </svg>
      <div className="min-w-0 space-y-1">
        {labels.map((label, i) => (
          <div key={i} className="flex items-center gap-1.5 text-[10px]">
            <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
            <span className="truncate text-foreground/65">{label}</span>
            <span className="ml-auto shrink-0 pl-1 text-foreground/40">{slices[i]?.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function MeetingChart({ data, onClose }: { data: ChartData; onClose: () => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-primary/20 bg-primary/5">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-[11px] font-semibold text-foreground/75">{data.title}</span>
        <button type="button" onClick={onClose} className="text-muted-foreground transition-colors hover:text-foreground">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="px-3 pb-3">
        {data.labels.length === 0 || data.values.length === 0
          ? <p className="py-2 text-center text-[11px] text-muted-foreground">No data to display.</p>
          : data.chart_type === 'donut'
            ? <SvgDonutChart labels={data.labels} values={data.values} />
            : <SvgBarChart labels={data.labels} values={data.values} />
        }
      </div>
    </div>
  )
}

function MOMDetailModal({ record, onClose }: { record: GeneratedMOMRecord; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative flex h-[80vh] w-full max-w-[70vw] flex-col overflow-hidden rounded-2xl border border-border/50 bg-card shadow-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border/50 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-foreground/90">{record.title}</h2>
            {record.meetingDate && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {new Date(record.meetingDate).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </p>
            )}
          </div>
          <Button variant="ghost" size="icon" className="ml-4 h-8 w-8 shrink-0" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="p-5">
            <StructuredMOMView record={record} />
          </div>
        </ScrollArea>
      </div>
    </div>
  )
}

function StructuredMOMView({ record }: { record: GeneratedMOMRecord }) {
  const mom = record.mom
  const metadata = mom.metadata
  const actionGroups = groupActionItemsByGroup(mom.action_items ?? [])

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl border border-border/50 bg-card/40">
        <div className="grid gap-px bg-border/50 md:grid-cols-2 xl:grid-cols-4">
          <MOMMetaCell label="Meeting" value={metadata?.title || record.title || 'Untitled MOM'} />
          <MOMMetaCell label="Date" value={metadata?.date || '—'} />
          <MOMMetaCell label="Time" value={metadata?.date_time || '—'} />
          <MOMMetaCell label="Mode" value={metadata?.mode || '—'} />
          <MOMMetaCell label="Type" value={metadata?.meeting_type || '—'} />
          <MOMMetaCell label="Facilitator" value={metadata?.facilitator || '—'} />
          <MOMMetaCell label="Duration" value={metadata?.duration || '—'} />
          <MOMMetaCell label="Recording" value={metadata?.meeting_recording || 'Not provided'} />
        </div>
      </section>

      {metadata?.attendees?.length > 0 && (
        <MOMTable
          title="Attendees"
          columns={['Name', 'Role']}
          rows={metadata.attendees.map(attendee => [attendee.name || '—', attendee.role || '—'])}
        />
      )}

      {mom.agenda_items?.length > 0 && (
        <section className="rounded-2xl border border-border/50 bg-card/35 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Agenda</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {mom.agenda_items.map(item => (
              <span key={item} className="rounded-full border border-border/60 bg-background/60 px-3 py-1 text-xs text-foreground/85">
                {item}
              </span>
            ))}
          </div>
        </section>
      )}

      {mom.executive_summary && (
        <section className="rounded-2xl border border-border/50 bg-card/35 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Executive Summary</h3>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-foreground/88">{mom.executive_summary}</p>
        </section>
      )}

      {mom.key_discussions?.length > 0 && (
        <MOMTable
          title="Key Discussions"
          columns={['Topic', 'Summary', 'Outcome']}
          rows={mom.key_discussions.map(item => [item.topic || '—', item.summary || '—', item.outcome || '—'])}
        />
      )}

      {mom.decisions?.length > 0 && (
        <MOMTable
          title="Decisions"
          columns={['Decision', 'Decided By', 'Rationale']}
          rows={mom.decisions.map(item => [item.decision || '—', item.decided_by || '—', item.rationale || '—'])}
        />
      )}

      {actionGroups.map(group => (
        <MOMTable
          key={group.group}
          title={`Action Items — ${group.group}`}
          columns={['#', 'Task', 'Owner', 'Priority', 'Due Date']}
          rows={group.items.map(item => [
            String(item.serial || '—'),
            item.task || '—',
            item.owner || '—',
            item.priority || '—',
            item.due_date || '—',
          ])}
        />
      ))}

      {mom.risks_and_concerns?.length > 0 && (
        <MOMTable
          title="Risks & Concerns"
          columns={['Risk', 'Raised By', 'Impact']}
          rows={mom.risks_and_concerns.map(item => [item.risk || '—', item.raised_by || '—', item.impact || '—'])}
        />
      )}

      {(mom.next_steps || mom.next_meeting) && (
        <section className="grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-border/50 bg-card/35 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Next Steps</h3>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-foreground/88">{mom.next_steps || '—'}</p>
          </section>
          <section className="rounded-2xl border border-border/50 bg-card/35 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Next Meeting</h3>
            <p className="mt-3 text-sm leading-6 text-foreground/88">{mom.next_meeting || 'Not decided'}</p>
          </section>
        </section>
      )}
    </div>
  )
}

function MOMMetaCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card/65 px-4 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm text-foreground/88">{value}</div>
    </div>
  )
}

function MOMTable({ title, columns, rows }: { title: string; columns: string[]; rows: string[][] }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border/50 bg-card/35">
      <div className="border-b border-border/50 px-4 py-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{title}</h3>
      </div>
      <div className="overflow-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-background/65 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            <tr>
              {columns.map(column => (
                <th key={column} className="px-4 py-3 font-semibold">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${title}-${index}`} className="border-t border-border/40">
                {row.map((cell, cellIndex) => (
                  <td key={`${title}-${index}-${cellIndex}`} className="px-4 py-3 align-top text-foreground/88">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function groupActionItemsByGroup(items: GeneratedMOMRecord['mom']['action_items']) {
  const groups = new Map<string, typeof items>()
  items.forEach(item => {
    const key = item.group || 'General'
    const current = groups.get(key) ?? []
    current.push(item)
    groups.set(key, current)
  })

  return Array.from(groups.entries()).map(([group, groupedItems]) => ({
    group,
    items: groupedItems,
  }))
}

function buildMeetingLiveSystemInstruction(meeting: MeetingRecord, transcriptText: string, relatedMOMs: GeneratedMOMRecord[]) {
  const speakerSegments: Record<string, number> = {}
  for (const seg of meeting.segments) {
    speakerSegments[seg.speakerName] = (speakerSegments[seg.speakerName] || 0) + 1
  }
  const speakerStats = Object.entries(speakerSegments)
    .sort(([, a], [, b]) => b - a)
    .map(([name, count]) => `${name}: ${count}`)
    .join(', ')

  const mom = relatedMOMs[0]?.mom
  const actions = mom?.action_items ?? []
  const ownerMap: Record<string, number> = {}
  const priorityMap: Record<string, number> = {}
  for (const item of actions) {
    if (item.owner) ownerMap[item.owner] = (ownerMap[item.owner] || 0) + 1
    if (item.priority) priorityMap[item.priority] = (priorityMap[item.priority] || 0) + 1
  }

  const dataLines = [
    '',
    'QUANTITATIVE DATA (use these exact values when calling show_chart):',
    `Speaker segments: ${speakerStats || 'none'}`,
    `Action items (${actions.length} total): by owner — ${Object.entries(ownerMap).map(([k, v]) => `${k}:${v}`).join(', ') || 'none'}`,
    `Action item priorities: ${Object.entries(priorityMap).map(([k, v]) => `${k}:${v}`).join(', ') || 'none'}`,
    `Decisions: ${mom?.decisions?.length ?? 0}, Key discussions: ${mom?.key_discussions?.length ?? 0}`,
  ]

  return [
    'You are FI MOM Live, a voice meeting assistant.',
    'Answer questions from ONLY the meeting transcript, generated MOM, and metadata below.',
    'If the answer is not explicitly present, say: This was not discussed in the meeting.',
    'Cite speaker names when the transcript supports it.',
    'Do not invent decisions, action owners, blockers, deadlines, dates, or attendees.',
    'If the user asks for a visual, describe that the visual is shown in the panel and answer with the exact values from QUANTITATIVE DATA.',
    'Keep answers concise and natural for voice.',
    'When discussing statistics or counts, mention the exact counts. The UI can render a matching chart from the provided quantitative data.',
    '',
    `Meeting: ${meeting.title || 'Untitled meeting'}`,
    `Date: ${new Date(meeting.startedAt ?? meeting.createdAt).toLocaleString()}`,
    `Participants: ${meeting.speakers.join(', ') || 'Unknown'}`,
    ...dataLines,
    '',
    'Transcript context:',
    transcriptText.slice(0, 14000),
  ].join('\n')
}

function encodeAudioChunk(samples: Float32Array, sampleRate: number) {
  const downsampled = downsampleTo16k(samples, sampleRate)
  if (downsampled.length === 0) return ''
  const bytes = new Uint8Array(downsampled.buffer)
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index])
  }
  return btoa(binary)
}

function calculateRms(samples: Float32Array) {
  if (samples.length === 0) return 0
  let sum = 0
  for (let index = 0; index < samples.length; index += 1) {
    sum += samples[index] * samples[index]
  }
  return Math.min(1, Math.sqrt(sum / samples.length) * 7)
}

function downsampleTo16k(samples: Float32Array, sourceSampleRate: number) {
  const targetSampleRate = 16000
  if (sourceSampleRate === targetSampleRate) {
    const direct = new Int16Array(samples.length)
    for (let index = 0; index < samples.length; index += 1) {
      direct[index] = floatToInt16(samples[index])
    }
    return direct
  }

  const ratio = sourceSampleRate / targetSampleRate
  const newLength = Math.max(1, Math.round(samples.length / ratio))
  const result = new Int16Array(newLength)
  let offset = 0

  for (let index = 0; index < newLength; index += 1) {
    const nextOffset = Math.min(samples.length, Math.round((index + 1) * ratio))
    let sum = 0
    let count = 0
    while (offset < nextOffset) {
      sum += samples[offset]
      count += 1
      offset += 1
    }
    result[index] = floatToInt16(count > 0 ? sum / count : 0)
  }

  return result
}

function floatToInt16(value: number) {
  const clamped = Math.max(-1, Math.min(1, value))
  return clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
}

function decodePcm16(base64Audio: string) {
  if (!base64Audio) return new Int16Array(0)
  const binary = atob(base64Audio)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new Int16Array(bytes.buffer)
}

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`
}

function getMeetingPreview(meeting: MeetingRecord) {
  const joined = meeting.segments.slice(0, 3).map(segment => `${segment.speakerName}: ${segment.text}`).join(' ')
  const text = joined || meeting.transcriptText || 'No transcript preview available.'
  return text.length > 180 ? `${text.slice(0, 177)}...` : text
}

interface ThreadsWorkspaceProps {
  onOpenMeeting: (meetingId: string) => void
}

export function ThreadsWorkspace({ onOpenMeeting }: ThreadsWorkspaceProps) {
  const { threads, activeThreadId, setActiveThreadId, createThread, deleteThread } = useThreadStore()
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [chatOpen, setChatOpen] = useState(false)

  const activeThread = useMemo(() => {
    return threads.find(t => t.id === activeThreadId) || null
  }, [threads, activeThreadId])

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) return
    const id = createThread(newTitle.trim(), newDesc.trim())
    setActiveThreadId(id)
    setNewTitle('')
    setNewDesc('')
    setShowCreateModal(false)
  }

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-[#020617] text-white">
      {/* Sidebar: Threads list */}
      <div className="w-80 border-r border-white/10 flex flex-col shrink-0 bg-[#090d16]/80 backdrop-blur-md">
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-wide uppercase text-white/70">Meeting Threads</h2>
          <Button 
            onClick={() => setShowCreateModal(true)} 
            size="sm" 
            className="h-8 gap-1 text-xs px-2.5 bg-primary/20 border border-primary/30 text-white hover:bg-primary/30"
          >
            <Plus className="h-3.5 w-3.5" />
            New Thread
          </Button>
        </div>

        <ScrollArea className="flex-1 min-h-0">
          <div className="p-3 space-y-2">
            {threads.length === 0 ? (
              <div className="text-center py-8 text-xs text-white/40">
                No threads created yet. Create one to group related meetings.
              </div>
            ) : (
              threads.map(t => {
                const isActive = t.id === activeThreadId
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveThreadId(t.id)
                      setChatOpen(false)
                    }}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all duration-200 flex flex-col gap-1.5 ${
                      isActive 
                        ? 'border-primary bg-primary/10 shadow-[0_0_12px_rgba(139,92,246,0.15)] text-white' 
                        : 'border-white/5 bg-white/2 hover:border-white/10 hover:bg-white/5 text-white/80'
                    }`}
                  >
                    <div className="font-semibold text-xs truncate w-full">{t.title}</div>
                    {t.description && (
                      <div className="text-[11px] text-white/50 line-clamp-1">{t.description}</div>
                    )}
                    <div className="flex items-center gap-3 mt-1 text-[9px] text-white/40 font-medium">
                      <span>{t.nodes?.length || 0} nodes</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
                      <span>{t.links?.length || 0} links</span>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Main Board View */}
      <div className="flex-1 flex flex-col min-h-0 relative">
        {activeThread ? (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Thread Header */}
            <div className="glass border-b border-white/10 px-6 py-4 flex items-center justify-between shrink-0 z-10">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-white truncate">{activeThread.title}</h2>
                  <Badge variant="outline" className="px-1.5 py-0 h-4.5 text-[9px] border-white/15 bg-white/5 text-white/80">
                    Thread Board
                  </Badge>
                </div>
                {activeThread.description && (
                  <p className="text-xs text-white/60 truncate mt-0.5">{activeThread.description}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button 
                  variant={chatOpen ? 'default' : 'outline'} 
                  size="sm"
                  onClick={() => setChatOpen(!chatOpen)}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Bot className="h-3.5 w-3.5" />
                  Ask Thread AI
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    if (confirm('Are you sure you want to delete this thread? All nodes and visual links will be lost.')) {
                      deleteThread(activeThread.id)
                    }
                  }}
                  className="h-8 w-8 text-red-400 hover:text-white hover:bg-red-500/20"
                  title="Delete Thread"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Content Split: Canvas + AI Chat panel */}
            <div className="flex-1 flex min-h-0 overflow-hidden relative">
              <MindmapCanvas threadId={activeThread.id} onOpenMeeting={onOpenMeeting} />

              {chatOpen && (
                <div className="w-[380px] border-l border-white/10 shrink-0 flex flex-col h-full bg-[#0b1329] z-20">
                  <ThreadChatPanel threadId={activeThread.id} onClose={() => setChatOpen(false)} />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-[#030712]">
            <div className="h-16 w-16 rounded-3xl bg-primary/10 flex items-center justify-center text-primary mb-4 border border-primary/20">
              <GitBranch className="h-7 w-7" />
            </div>
            <h3 className="text-sm font-semibold text-white">No Thread Selected</h3>
            <p className="text-xs text-white/50 max-w-sm mt-1 mb-6 leading-relaxed">
              Create a new thread or select one from the sidebar to group, link, and converse with a sequence of meetings.
            </p>
            <Button onClick={() => setShowCreateModal(true)} size="sm" className="bg-primary hover:bg-primary/90 text-white font-medium text-xs rounded-xl h-9">
              <Plus className="h-4 w-4 mr-1.5" /> Create New Thread
            </Button>
          </div>
        )}
      </div>

      {/* Create Thread Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0f172a] p-6 shadow-soft-lg animate-in fade-in zoom-in-95 duration-150 text-white">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-white">Create New Thread</h3>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-white/60 hover:text-white" onClick={() => setShowCreateModal(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Thread Title</label>
                <input 
                  type="text"
                  required
                  placeholder="e.g. Requirement Gathering Phase"
                  value={newTitle}
                  onChange={e => setNewTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-white/10 bg-white/5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-primary/80 focus:ring-1 focus:ring-primary/80"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Description (Optional)</label>
                <textarea 
                  placeholder="Summarize the goal of these connected sessions..."
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  rows={3}
                  className="w-full p-3 rounded-xl border border-white/10 bg-white/5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-primary/80 focus:ring-1 focus:ring-primary/80 resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" className="text-xs text-white/70 hover:text-white" onClick={() => setShowCreateModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" className="bg-primary hover:bg-primary/90 text-white text-xs px-4">
                  Create Thread
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

interface ThreadChatPanelProps {
  threadId: string
  onClose: () => void
}

export function ThreadChatPanel({ threadId, onClose }: ThreadChatPanelProps) {
  const { threads } = useThreadStore()
  const { meetings } = useMeetingStore()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const chatScrollRef = useRef<HTMLDivElement>(null)

  const thread = threads.find(t => t.id === threadId)

  const threadMeetings = useMemo(() => {
    if (!thread) return []
    const meetingIds = thread.nodes.map(n => n.meetingId).filter(Boolean) as string[]
    return meetings.filter(m => meetingIds.includes(m.id))
  }, [thread, meetings])

  const threadMeetingCount = threadMeetings.length

  // Auto scroll
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages])

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    const text = input.trim()
    if (!text || isStreaming) return

    setInput('')
    setMessages(prev => [...prev, { role: 'user', content: text }])
    setIsStreaming(true)

    // Add temporary AI message turn
    setMessages(prev => [...prev, { role: 'assistant', content: '' }])

    try {
      await streamThreadAiAnswer(threadMeetings, text, (delta) => {
        setMessages(prev => {
          const next = [...prev]
          const last = next[next.length - 1]
          if (last && last.role === 'assistant') {
            last.content += delta
          }
          return next
        })
      })
    } catch (err) {
      setMessages(prev => {
        const next = [...prev]
        const last = next[next.length - 1]
        if (last && last.role === 'assistant') {
          last.content = err instanceof Error ? err.message : String(err)
        }
        return next
      })
    } finally {
      setIsStreaming(false)
    }
  }

  return (
    <div className="flex flex-col h-full bg-[#0a1122]/90 backdrop-blur-md text-white">
      {/* Panel Header */}
      <div className="shrink-0 border-b border-white/10 px-4 py-3 flex items-center justify-between bg-[#0e172a]">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-primary" />
          <div>
            <h3 className="text-xs font-semibold text-white">Thread AI Context</h3>
            <p className="text-[10px] text-white/50">{threadMeetingCount} meetings linked</p>
          </div>
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-white/60 hover:text-white" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* Chat Messages */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="text-center py-8 px-4">
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary mb-3 border border-primary/20">
                <Sparkles className="h-4 w-4" />
              </div>
              <p className="text-xs font-semibold text-white/90">Ask anything about this thread</p>
              <p className="text-[10px] text-white/50 mt-1 max-w-xs mx-auto leading-relaxed">
                Gemini will search across all transcripts from the {threadMeetingCount} connected meetings to find answers, track requirements, or identify decisions.
              </p>
            </div>
          ) : (
            messages.map((m, idx) => {
              const isUser = m.role === 'user'
              return (
                <div key={idx} className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
                  {!isUser && (
                    <div className="h-6 w-6 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0 text-[10px] font-bold">
                      AI
                    </div>
                  )}
                  <div className={`flex flex-col max-w-[85%] ${isUser ? 'items-end' : 'items-start'}`}>
                    <div className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                      isUser 
                        ? 'bg-primary text-primary-foreground rounded-tr-none' 
                        : 'bg-white/5 border border-white/10 text-white/90 rounded-tl-none'
                    }`}>
                      {m.content ? m.content : (
                        <span className="flex items-center gap-1 text-[10px] text-white/40">
                          <Loader2 className="h-3 w-3 animate-spin" /> Thinking...
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
          <div ref={chatScrollRef} />
        </div>
      </ScrollArea>

      {/* Message Input Form */}
      <form onSubmit={handleSend} className="shrink-0 p-3 border-t border-white/10 bg-[#0c1324] flex gap-2">
        <input
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder={threadMeetingCount === 0 ? "Link meetings first..." : "Ask Gemini about thread..."}
          disabled={threadMeetingCount === 0 || isStreaming}
          className="flex-1 h-9 px-3 rounded-xl border border-white/10 bg-white/5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-primary/80 focus:ring-1 focus:ring-primary/80 disabled:opacity-50"
        />
        <Button 
          type="submit" 
          size="icon" 
          disabled={!input.trim() || isStreaming || threadMeetingCount === 0}
          className="h-9 w-9 bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
        </Button>
      </form>
    </div>
  )
}
