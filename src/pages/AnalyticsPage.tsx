import { useMemo, useState, type ReactNode } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell,
} from 'recharts'
import { Clock, FileText, Users, CheckCircle2 } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { PremiumSelect } from '../components/ui/premium-select'
import { Badge } from '@/components/ui/badge'
import { useMeetingStore } from '../store/meetingStore'
import { useTaskStore } from '../store/taskStore'
import type { LucideIcon } from 'lucide-react'

// ─── Stop words ───────────────────────────────────────────────────────────────
const STOP_WORDS = new Set([
  'the','a','an','and','or','but','in','on','at','to','for','of','with','by',
  'from','is','are','was','were','be','been','being','have','has','had','do',
  'does','did','will','would','could','should','may','might','this','that',
  'these','those','i','we','you','he','she','they','it','me','us','him','her',
  'them','my','our','your','his','their','its','what','when','where','who',
  'which','how','why','all','also','just','so','if','as','up','out','about',
  'into','than','then','there','can','not','no','yes','ok','okay','like',
  'know','think','need','want','going','get','got','make','made','go','come',
  'see','said','say','um','uh','yeah','right','actually','basically','really',
  'very','too','more','some','any','one','two','three','four','five','time',
  'now','new','good','well','much','many','lot','bit','thing','things','way',
  'over','through','after','before','because','even','back','still','let',
  'put','take','look','use','used','using','tell','told','show','shows','per',
  'every','first','last','next','here','there','where','so','that','been',
  'its','their','those','same','each','other','both','while','during','only',
])

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getMonday(d: Date): Date {
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  const mon = new Date(d)
  mon.setDate(diff)
  mon.setHours(0, 0, 0, 0)
  return mon
}

function weekLabel(d: Date): string {
  return d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
}

function fmtDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

function fmtSeconds(s: number): string {
  if (s >= 3600) return `${(s / 3600).toFixed(1)}h`
  if (s >= 60)   return `${Math.round(s / 60)}m`
  return `${Math.round(s)}s`
}

// ─── Chart constants ──────────────────────────────────────────────────────────
const TICK = { fill: '#94a3b8', fontSize: 11 }
const GRID = 'rgba(148,163,184,0.12)'
const TASK_COLORS = { todo: '#f59e0b', in_progress: '#3b82f6', completed: '#10b981' }
const TERM_PALETTE = [
  '#8b5cf6','#6366f1','#3b82f6','#06b6d4','#10b981',
  '#a78bfa','#818cf8','#7dd3fc','#34d399','#f472b6',
]

// ─── Tooltip ──────────────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }: {
  active?: boolean; payload?: Array<{ color?: string; fill?: string; name?: string; value?: number; unit?: string; payload?: unknown }>; label?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-border/50 bg-card/95 px-3 py-2 text-sm shadow-lg backdrop-blur-md">
      {label && <p className="mb-1 font-medium text-foreground/90">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="text-xs" style={{ color: p.color ?? p.fill ?? '#8b5cf6' }}>
          {p.name ? `${p.name}: ` : ''}{p.value}{p.unit ?? ''}
        </p>
      ))}
    </div>
  )
}

// Speaker-specific tooltip (typed to avoid recharts payload inference issues)
function SpeakerTooltip({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload: { name: string; pct: number; display: string } }> }) {
  if (!active || !payload?.length) return null
  const d = payload[0]?.payload
  return (
    <div className="rounded-xl border border-border/50 bg-card/95 px-3 py-2 text-xs shadow-lg backdrop-blur-md">
      <p className="font-semibold text-foreground/90">{d?.name}</p>
      <p className="text-muted-foreground/80">{d?.pct}% of meeting · {d?.display} speaking</p>
    </div>
  )
}

// ─── Layout primitives ────────────────────────────────────────────────────────
function Panel({ title, sub, children, action }: {
  title: string; sub: string; children: ReactNode; action?: ReactNode
}) {
  return (
    <section className="premium-glass p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground/90">{title}</h2>
          <p className="text-xs text-muted-foreground/80">{sub}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border/60 bg-background/50 px-4 py-8 text-center text-sm text-muted-foreground/70">
      {text}
    </div>
  )
}

function MetricCard({ icon: Icon, label, value, sub }: {
  icon: LucideIcon; label: string; value: string; sub?: string
}) {
  return (
    <div className="premium-card group p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <p className="text-xs font-medium text-muted-foreground/80">{label}</p>
          <div className="text-3xl font-bold tracking-tighter text-foreground/90">{value}</div>
          {sub && <p className="text-xs text-muted-foreground/60 truncate">{sub}</p>}
        </div>
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform duration-300 group-hover:scale-110 shadow-soft">
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function AnalyticsPage() {
  const meetings = useMeetingStore(s => s.meetings)
  const tasks    = useTaskStore(s => s.tasks)
  const [selectedMeetingId, setSelectedMeetingId] = useState<string>('all')

  // Summary metrics
  const totalDuration  = useMemo(() => meetings.reduce((s, m) => s + m.durationSeconds, 0), [meetings])
  const uniqueSpeakers = useMemo(() => new Set(meetings.flatMap(m => m.speakers)).size, [meetings])
  const completedCount = useMemo(() => tasks.filter(t => t.status === 'completed').length, [tasks])
  const completionRate = tasks.length ? Math.round((completedCount / tasks.length) * 100) : 0

  // ── Panel 1: Meeting frequency – 8 weeks ──────────────────────────────────
  const weekFreq = useMemo(() => {
    const now = new Date()
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const ref = new Date(now)
      ref.setDate(now.getDate() - (7 - i) * 7)
      const mon = getMonday(ref)
      const end = new Date(mon)
      end.setDate(mon.getDate() + 7)
      return { start: mon.getTime(), end: end.getTime(), label: weekLabel(mon), count: 0 }
    })
    meetings.forEach(m => {
      const t = m.startedAt ?? m.createdAt
      const w = weeks.find(w => t >= w.start && t < w.end)
      if (w) w.count++
    })
    return weeks.map(({ label, count }) => ({ week: label, meetings: count }))
  }, [meetings])

  const maxWeekMeetings = useMemo(() => Math.max(...weekFreq.map(w => w.meetings), 1), [weekFreq])

  // ── Panel 2: Speaker talk-time ────────────────────────────────────────────
  const speakerTime = useMemo(() => {
    const segs = selectedMeetingId === 'all'
      ? meetings.flatMap(m => m.segments)
      : (meetings.find(m => m.id === selectedMeetingId)?.segments ?? [])

    const map = new Map<string, { dur: number; color: string }>()
    segs.forEach(s => {
      const prev = map.get(s.speakerName) ?? { dur: 0, color: s.speakerColor || '#8b5cf6' }
      map.set(s.speakerName, {
        dur: prev.dur + (s.duration ?? 0),
        color: prev.color || '#8b5cf6',
      })
    })

    const total = Array.from(map.values()).reduce((s, v) => s + v.dur, 0) || 1
    return Array.from(map.entries())
      .map(([name, { dur, color }]) => ({
        name,
        pct: Math.round((dur / total) * 100),
        seconds: Math.round(dur),
        display: fmtSeconds(dur),
        color: color || '#8b5cf6',
      }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 10)
  }, [meetings, selectedMeetingId])

  // ── Panel 3: Task completion ──────────────────────────────────────────────
  const taskPie = useMemo(() => [
    { name: 'To Do',       value: tasks.filter(t => t.status === 'todo').length,        color: TASK_COLORS.todo },
    { name: 'In Progress', value: tasks.filter(t => t.status === 'in_progress').length, color: TASK_COLORS.in_progress },
    { name: 'Done',        value: tasks.filter(t => t.status === 'completed').length,   color: TASK_COLORS.completed },
  ].filter(d => d.value > 0), [tasks])

  const perMeetingTasks = useMemo(() => {
    const map = new Map<string, { name: string; todo: number; in_progress: number; completed: number }>()
    tasks.forEach(t => {
      const key  = t.meetingId ?? '__unlinked__'
      const name = t.meetingId
        ? (meetings.find(m => m.id === t.meetingId)?.title ?? 'Unknown')
        : 'Unlinked tasks'
      const prev = map.get(key) ?? { name, todo: 0, in_progress: 0, completed: 0 }
      if (t.status === 'todo') prev.todo++
      else if (t.status === 'in_progress') prev.in_progress++
      else prev.completed++
      map.set(key, prev)
    })
    return Array.from(map.values())
      .sort((a, b) => (b.todo + b.in_progress + b.completed) - (a.todo + a.in_progress + a.completed))
      .slice(0, 5)
      .map(r => ({ ...r, name: r.name.length > 24 ? r.name.slice(0, 24) + '…' : r.name }))
  }, [tasks, meetings])

  // ── Panel 4: Top domain terms – last 30 days ──────────────────────────────
  const topTerms = useMemo(() => {
    const since = Date.now() - 30 * 86_400_000
    const freq  = new Map<string, number>()
    meetings
      .filter(m => (m.startedAt ?? m.createdAt) >= since)
      .flatMap(m => m.segments)
      .forEach(seg => {
        seg.text
          .toLowerCase()
          .replace(/[^a-z\s'-]/g, ' ')
          .split(/\s+/)
          .forEach(w => {
            const clean = w.replace(/^['-]+|['-]+$/g, '')
            if (clean.length >= 3 && !STOP_WORDS.has(clean)) {
              freq.set(clean, (freq.get(clean) ?? 0) + 1)
            }
          })
      })
    const sorted   = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 20)
    const maxCount = sorted[0]?.[1] ?? 1
    return sorted.map(([term, count], i) => ({
      term, count,
      size:    0.72 + (count / maxCount) * 0.95,
      opacity: 0.46 + (count / maxCount) * 0.54,
      color:   TERM_PALETTE[i % TERM_PALETTE.length],
    }))
  }, [meetings])

  return (
    <div className="page-shell flex h-full flex-col">
      {/* Header */}
      <div className="glass shrink-0 border-b border-border/50 px-6 py-5">
        <h1 className="panel-title text-2xl font-bold text-foreground/90">Analytics</h1>
        <p className="text-sm text-muted-foreground/80">
          Live rollups from {meetings.length} saved recording{meetings.length !== 1 ? 's' : ''} and {tasks.length} tracked task{tasks.length !== 1 ? 's' : ''}.
        </p>
      </div>

      <ScrollArea className="flex-1">
        <div className="mx-auto w-full max-w-6xl space-y-6 px-6 py-6">

          {/* Metric strip */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              icon={FileText}
              label="Saved meetings"
              value={String(meetings.length)}
              sub={meetings.length ? `Latest: ${new Date(meetings[0].startedAt ?? meetings[0].createdAt).toLocaleDateString('en-IN')}` : undefined}
            />
            <MetricCard
              icon={Clock}
              label="Total recorded"
              value={fmtDuration(totalDuration)}
              sub={meetings.length > 1 ? `Avg ${fmtDuration(Math.round(totalDuration / meetings.length))} / meeting` : undefined}
            />
            <MetricCard
              icon={Users}
              label="Unique speakers"
              value={String(uniqueSpeakers)}
              sub={meetings.length ? `Across all recordings` : undefined}
            />
            <MetricCard
              icon={CheckCircle2}
              label="Task completion"
              value={`${completionRate}%`}
              sub={tasks.length ? `${completedCount} of ${tasks.length} done` : 'No tasks yet'}
            />
          </div>

          {/* ── Panel 1: Meeting Frequency ─────────────────────────────────── */}
          <Panel
            title="Meeting Frequency"
            sub="Number of recorded meetings per calendar week — last 8 weeks."
            action={
              <Badge variant="secondary" className="rounded-full shadow-soft font-medium shrink-0">
                8 weeks
              </Badge>
            }
          >
            {meetings.length === 0 ? (
              <EmptyState text="Start recording meetings to see your weekly frequency here." />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={weekFreq} barSize={30} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
                  <defs>
                    <linearGradient id="freqGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%"   stopColor="#8b5cf6" stopOpacity={0.92} />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity={0.52} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="week"     tick={TICK} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} domain={[0, Math.max(maxWeekMeetings + 1, 4)]} tick={TICK} axisLine={false} tickLine={false} width={24} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(139,92,246,0.07)', radius: 6 }} />
                  <Bar dataKey="meetings" name="Meetings" fill="url(#freqGrad)" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Panel>

          {/* ── Row: Speaker talk-time + Task completion ───────────────────── */}
          <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">

            {/* Panel 2: Speaker Talk-time */}
            <Panel
              title="Speaker Talk-time"
              sub="Share of total speaking seconds per speaker across transcript segments."
              action={
                 meetings.length > 0 ? (
                   <PremiumSelect
                     size="sm"
                     value={selectedMeetingId}
                     onChange={e => setSelectedMeetingId(e.target.value)}
                     className="shrink-0 max-w-[160px] md:max-w-[200px]"
                   >
                     <option value="all">All meetings</option>
                     {meetings.slice(0, 15).map(m => (
                       <option key={m.id} value={m.id}>
                         {m.title.length > 25 ? m.title.slice(0, 25) + '…' : m.title}
                       </option>
                     ))}
                   </PremiumSelect>
                 ) : undefined
              }
            >
              {speakerTime.length === 0 ? (
                <EmptyState text="No speaker segments found for this selection." />
              ) : (
                <ResponsiveContainer width="100%" height={Math.max(200, speakerTime.length * 36 + 24)}>
                  <BarChart
                    data={speakerTime}
                    layout="vertical"
                    barSize={20}
                    margin={{ top: 2, right: 48, bottom: 0, left: 4 }}
                  >
                    <CartesianGrid horizontal={false} strokeDasharray="3 3" stroke={GRID} />
                    <XAxis
                      type="number"
                      dataKey="pct"
                      tick={TICK}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => `${v}%`}
                      domain={[0, 100]}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      tick={TICK}
                      axisLine={false}
                      tickLine={false}
                      width={88}
                    />
                    <Tooltip
                      content={<SpeakerTooltip />}
                      cursor={{ fill: 'rgba(139,92,246,0.06)' }}
                    />
                    <Bar dataKey="pct" name="Talk %" radius={[0, 5, 5, 0]}>
                      {speakerTime.map((entry, i) => (
                        <Cell key={i} fill={entry.color} fillOpacity={0.85} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Panel>

            {/* Panel 3: Action Item Completion */}
            <Panel title="Action Item Completion" sub="Status breakdown of tracked tasks from your task board.">
              {tasks.length === 0 ? (
                <EmptyState text="Create action items in the Tasks page to track completion rates." />
              ) : (
                <div className="space-y-4">

                  {/* Donut with CSS-overlay center label */}
                  <div className="relative flex justify-center">
                    <ResponsiveContainer width="100%" height={192}>
                      <PieChart>
                        <Pie
                          data={taskPie}
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={76}
                          dataKey="value"
                          startAngle={90}
                          endAngle={-270}
                          strokeWidth={0}
                        >
                          {taskPie.map((entry, i) => (
                            <Cell key={i} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="text-center">
                        <div className="text-2xl font-bold leading-none text-foreground/90">{tasks.length}</div>
                        <div className="mt-1 text-[10px] font-medium text-muted-foreground/60 uppercase tracking-wider">tasks</div>
                      </div>
                    </div>
                  </div>

                  {/* Legend */}
                  <div className="flex flex-wrap justify-center gap-3 pb-1">
                    {taskPie.map(item => (
                      <div key={item.name} className="flex items-center gap-1.5 text-xs text-muted-foreground/80">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                        {item.name}
                        <span className="font-semibold text-foreground/80">{item.value}</span>
                      </div>
                    ))}
                  </div>

                  {/* Per-meeting stacked breakdown */}
                  {perMeetingTasks.length > 0 && (
                    <div className="border-t border-border/30 pt-3">
                      <p className="mb-2.5 text-xs font-medium text-muted-foreground/70">By meeting</p>
                      <div className="space-y-2.5">
                        {perMeetingTasks.map(r => {
                          const total = r.todo + r.in_progress + r.completed
                          return (
                            <div key={r.name}>
                              <div className="mb-1 flex items-center justify-between gap-2">
                                <span className="truncate text-xs text-foreground/80">{r.name}</span>
                                <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/60">{total}</span>
                              </div>
                              <div className="flex h-1.5 overflow-hidden rounded-full bg-muted/40">
                                {r.completed > 0 && (
                                  <div
                                    className="h-full transition-all"
                                    style={{ width: `${(r.completed / total) * 100}%`, backgroundColor: TASK_COLORS.completed }}
                                  />
                                )}
                                {r.in_progress > 0 && (
                                  <div
                                    className="h-full transition-all"
                                    style={{ width: `${(r.in_progress / total) * 100}%`, backgroundColor: TASK_COLORS.in_progress }}
                                  />
                                )}
                                {r.todo > 0 && (
                                  <div
                                    className="h-full transition-all"
                                    style={{ width: `${(r.todo / total) * 100}%`, backgroundColor: TASK_COLORS.todo }}
                                  />
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Panel>
          </div>

          {/* ── Panel 4: Top Domain Terms ──────────────────────────────────── */}
          <Panel
            title="Top Domain Terms"
            sub="Most frequent words from transcripts in the last 30 days. Common stop words excluded."
            action={
              topTerms.length > 0 ? (
                <Badge variant="secondary" className="rounded-full shadow-soft font-medium shrink-0">
                  Last 30 days
                </Badge>
              ) : undefined
            }
          >
            {topTerms.length === 0 ? (
              <EmptyState text="Record meetings this month to see recurring domain terms from your transcripts." />
            ) : (
              <div className="flex flex-wrap gap-2.5 px-1 py-2">
                {topTerms.map(({ term, size, opacity, color, count }) => (
                  <span
                    key={term}
                    title={`${count} occurrence${count !== 1 ? 's' : ''}`}
                    className="cursor-default rounded-full border border-border/30 px-3 py-1 font-medium leading-none transition-all duration-200 hover:scale-105 hover:border-border/60 hover:shadow-soft"
                    style={{
                      fontSize:        `${size}rem`,
                      opacity,
                      color,
                      backgroundColor: `${color}14`,
                    }}
                  >
                    {term}
                  </span>
                ))}
              </div>
            )}
          </Panel>

        </div>
      </ScrollArea>
    </div>
  )
}
