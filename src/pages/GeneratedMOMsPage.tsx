import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Cloud, CloudOff, FileText, LayoutGrid, List, RefreshCw, Trash2 } from 'lucide-react'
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

  if (selected) return <GeneratedMOMDetail record={selected} onBack={() => setSelectedId(null)} />

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold">Generated MOMs</h1>
          <p className="text-sm text-muted-foreground">All generated MOM reports saved locally and synced to Supabase when configured.</p>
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
          <Button variant="outline" onClick={refreshCloudMOMs}>
            <RefreshCw className="h-4 w-4" />
            Refresh Cloud
          </Button>
        </div>
      </div>

      {message && <div className="shrink-0 border-b border-border px-6 py-2 text-xs text-muted-foreground">{message}</div>}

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
        <div className="mx-auto w-full max-w-5xl space-y-3 px-6 py-5">
          {moms.length === 0 && (
            <div className="flex min-h-[300px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileText className="h-5 w-5" />
              </div>
              <div className="text-sm font-semibold">No generated MOMs yet</div>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Generate a MOM from the MOM page and it will appear here.
              </p>
            </div>
          )}

          {moms.map(record => (
            <article
              key={record.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId(record.id)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') setSelectedId(record.id)
              }}
              className="cursor-pointer rounded-lg border border-border bg-card p-4 shadow-sm transition-all duration-200 hover:border-primary/50 hover:shadow-md motion-safe:hover:-translate-y-0.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{record.title}</h2>
                    <CloudStatus record={record} />
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <span>{record.meetingDate || 'No meeting date'}</span>
                    <span>{new Date(record.createdAt).toLocaleString()}</span>
                    <span>{(record.mom.action_items?.length ?? (record.mom as any).actionItemsVendor?.length ?? 0) + ((record.mom as any).actionItemsClient?.length ?? 0)} action items</span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={event => {
                    event.stopPropagation()
                    deleteGeneratedMOM(record.id)
                  }}
                  title="Delete generated MOM"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </article>
          ))}
        </div>
      </ScrollArea>
      )}
    </div>
  )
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
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex shrink-0 items-center gap-3 border-b border-border bg-card px-6 py-4">
        <Button variant="ghost" size="icon-sm" onClick={onBack} title="Back to generated MOMs">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-lg font-semibold">{record.title}</h1>
          <p className="text-sm text-muted-foreground">{new Date(record.createdAt).toLocaleString()}</p>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <pre className="mx-auto w-full max-w-4xl whitespace-pre-wrap px-6 py-5 text-sm leading-6">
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
