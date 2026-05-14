import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ChevronDown, ChevronRight, Cloud, CloudOff, FileText, Folder, FolderOpen, LayoutGrid, List, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { CalendarView, type CalendarItem } from '../components/CalendarView'
import { useMOMArchiveStore, type GeneratedMOMRecord } from '../store/momArchiveStore'
import { fetchCloudMOMs, isCloudMOMsConfigured } from '../utils/cloudMoms'
import { formatMOMAsText } from '../utils/momFormatter'

export default function GeneratedMOMsPage() {
  const moms = useMOMArchiveStore(s => s.moms)
  const deleteGeneratedMOM = useMOMArchiveStore(s => s.deleteGeneratedMOM)
  const upsertGeneratedMOMs = useMOMArchiveStore(s => s.upsertGeneratedMOMs)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [expandedIds, setExpandedIds] = useState<string[]>([])
  const [expandedDates, setExpandedDates] = useState<string[]>([])
  const [calendarCursor, setCalendarCursor] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const selected = useMemo(() => moms.find(record => record.id === selectedId) ?? null, [moms, selectedId])

  const calendarItems = useMemo<CalendarItem[]>(() => moms.map(record => ({
    id: record.id,
    date: parseMOMDate(record),
    title: record.title || 'Untitled MOM',
    subtitle: record.meetingDate || undefined,
  })), [moms])

  const refreshCloudMOMs = async () => {
    if (!isCloudMOMsConfigured()) {
      setMessage('Supabase MOM sync is not configured.')
      return
    }

    setMessage('Refreshing generated MOMs...')
    try {
      const records = await fetchCloudMOMs()
      upsertGeneratedMOMs(records)
      setMessage(`Loaded ${records.length} generated MOMs.`)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    refreshCloudMOMs()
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

  if (selected) return <GeneratedMOMDetail record={selected} onBack={() => setSelectedId(null)} />

  return (
    <div className="page-shell flex h-full min-h-0 flex-col">
      <div className="glass flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/50 px-6 py-5">
        <div>
          <h1 className="panel-title text-2xl font-bold text-foreground/90">Generated MOMs</h1>
          <p className="text-sm text-muted-foreground/80">All generated MOM reports saved locally and synced to Supabase when configured.</p>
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
          </div>
          <Button variant="outline" onClick={refreshCloudMOMs}>
            <RefreshCw className="h-4 w-4" />
            Refresh Cloud
          </Button>
        </div>
      </div>

      {message && <div className="shrink-0 border-b border-border/50 px-6 py-2 text-xs text-muted-foreground">{message}</div>}

      {view === 'calendar' && (
        <CalendarView
          items={calendarItems}
          cursor={calendarCursor}
          onCursorChange={setCalendarCursor}
          onItemClick={setSelectedId}
          emptyDayLabel="No MOMs on this day."
        />
      )}

      {view === 'list' && (
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto w-full max-w-5xl space-y-4 px-6 py-5">
          {moms.length === 0 && (
            <div className="surface-panel flex min-h-[320px] flex-col items-center justify-center rounded-[1.8rem] border border-dashed px-6 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <FileText className="h-5 w-5" />
              </div>
              <div className="text-sm font-semibold">No generated MOMs yet</div>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Generate a MOM from the MOM page and it will appear here.
              </p>
            </div>
          )}

          {groupMOMsByDate(moms).map(({ dateKey, dateLabel, items }) => {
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
                    {items.length} {items.length === 1 ? 'MOM' : 'MOMs'}
                  </span>
                  {isExpanded
                    ? <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground" />
                    : <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
                  }
                </button>

                {isExpanded && (
                  <div className="ml-6 mt-2 space-y-2 border-l border-border/50 pl-4">
                    {items.map(record => (
                      <article
                        key={record.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedId(record.id)}
                        onKeyDown={event => {
                          if (event.key === 'Enter' || event.key === ' ') setSelectedId(record.id)
                        }}
                        className="group premium-glass shadow-hover-lift relative cursor-pointer overflow-hidden rounded-[1.45rem] px-4 py-3.5 transition-all duration-300 hover:bg-muted/20"
                      >
                        <div className="absolute left-0 top-0 h-full w-1.5 bg-gradient-to-b from-blue-500 to-violet-500 opacity-60 transition-opacity group-hover:opacity-100" />
                        <div className="flex items-start justify-between gap-3 pl-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <h2 className="line-clamp-1 text-[15px] font-semibold tracking-tight text-foreground/92">{record.title}</h2>
                              <CloudStatus record={record} />
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground/88">
                              <span>{new Date(record.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                              <span>{getActionItemCount(record)} actions</span>
                              <span>{record.mom.decisions?.length ?? 0} decisions</span>
                              <span>{record.cloudSyncStatus === 'synced' ? 'Cloud copy' : 'Local copy'}</span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-within:opacity-100">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={event => { event.stopPropagation(); toggleExpanded(record.id) }}
                              title="Toggle details"
                              className={`transition-transform ${expandedIds.includes(record.id) ? 'rotate-180' : ''}`}
                            >
                              <ChevronDown className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={event => { event.stopPropagation(); deleteGeneratedMOM(record.id) }}
                              title="Delete generated MOM"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="mt-3 grid gap-3 pl-3 md:grid-cols-[minmax(0,1fr)_10rem]">
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Preview</div>
                            <p className="mt-1 line-clamp-2 text-sm leading-6 text-foreground/86">{getMomPreview(record)}</p>
                          </div>
                          <div className="flex items-end justify-end">
                            <button
                              type="button"
                              onClick={event => { event.stopPropagation(); toggleExpanded(record.id) }}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary transition hover:text-primary/80"
                            >
                              {expandedIds.includes(record.id) ? 'Hide details' : 'Show details'}
                              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expandedIds.includes(record.id) ? 'rotate-180' : ''}`} />
                            </button>
                          </div>
                        </div>

                        <AnimatePresence initial={false}>
                          {expandedIds.includes(record.id) && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.22, ease: 'easeOut' }}
                              className="overflow-hidden"
                              onClick={event => event.stopPropagation()}
                            >
                              <div className="mt-3 grid gap-2 pl-3 md:grid-cols-3">
                                <CompactSection title="Decisions" value={toPreviewText(record.mom.decisions?.[0], 'None captured.')} />
                                <CompactSection title="Actions" value={getActionPreview(record)} />
                                <CompactSection title="Notes" value={(record.mom as any).notes?.[0] || 'No notes section.'} />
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
    </div>
  )
}

function groupMOMsByDate(moms: GeneratedMOMRecord[]): { dateKey: string; dateLabel: string; items: GeneratedMOMRecord[] }[] {
  const groups = new Map<string, GeneratedMOMRecord[]>()
  for (const record of moms) {
    const d = parseMOMDate(record)
    const key = d.toLocaleDateString('en-CA')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(record)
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

function parseMOMDate(record: GeneratedMOMRecord): Date {
  const raw = record.meetingDate
  if (raw) {
    const parsed = new Date(raw)
    if (!isNaN(parsed.getTime())) return parsed
  }
  return new Date(record.createdAt)
}

function GeneratedMOMDetail({ record, onBack }: { record: GeneratedMOMRecord; onBack: () => void }) {
  return (
    <div className="page-shell flex h-full min-h-0 flex-col">
      <div className="glass flex shrink-0 items-center gap-3 border-b border-border/50 px-6 py-5">
        <Button variant="ghost" size="icon" onClick={onBack} title="Back to generated MOMs" className="shadow-hover-lift h-9 w-9">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="panel-title text-2xl font-bold text-foreground/90">{record.title}</h1>
          <p className="text-sm font-medium text-muted-foreground/80 mt-1">{new Date(record.createdAt).toLocaleString()}</p>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <pre className="premium-glass mx-auto my-6 w-full max-w-4xl whitespace-pre-wrap px-6 py-5 text-sm leading-6">
          {formatMOMAsText(record.mom)}
        </pre>
      </ScrollArea>
    </div>
  )
}

function CloudStatus({ record }: { record: GeneratedMOMRecord }) {
  if (record.cloudSyncStatus === 'synced') {
    return <Badge variant="secondary" className="gap-1 rounded-md text-emerald-600"><Cloud className="h-3 w-3" />Synced</Badge>
  }

  if (record.cloudSyncStatus === 'failed') {
    return <Badge variant="outline" className="gap-1 rounded-md text-destructive" title={record.cloudSyncError}><CloudOff className="h-3 w-3" />Failed</Badge>
  }

  if (record.cloudSyncStatus === 'pending') return <Badge variant="secondary" className="rounded-md">Syncing</Badge>
  return <Badge variant="outline" className="rounded-md">Local</Badge>
}

function getMomPreview(record: GeneratedMOMRecord) {
  const text = formatMOMAsText(record.mom)
  return text.length > 180 ? `${text.slice(0, 177)}...` : text
}

function getActionItemCount(record: GeneratedMOMRecord) {
  return (record.mom.action_items?.length ?? (record.mom as any).actionItemsVendor?.length ?? 0) + ((record.mom as any).actionItemsClient?.length ?? 0)
}

function getActionPreview(record: GeneratedMOMRecord) {
  const first = record.mom.action_items?.[0]
  if (first) return toPreviewText(first, 'No action items captured.')
  const vendor = (record.mom as any).actionItemsVendor?.[0]
  if (vendor) return toPreviewText(vendor, 'No action items captured.')
  const client = (record.mom as any).actionItemsClient?.[0]
  if (client) return toPreviewText(client, 'No action items captured.')
  return 'No action items captured.'
}

function CompactSection({ title, value }: { title: string; value: string }) {
  return (
    <div className="surface-subtle rounded-[1.1rem] px-3 py-2.5">
      <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{title}</div>
      <p className="mt-1 line-clamp-3 text-[13px] leading-5 text-foreground/84">{value}</p>
    </div>
  )
}

function toPreviewText(value: unknown, fallback: string) {
  if (!value) return fallback
  if (typeof value === 'string') return value
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return fallback
    }
  }
  return String(value)
}
