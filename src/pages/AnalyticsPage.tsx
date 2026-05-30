import { useMemo, useState, useEffect } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line
} from 'recharts'
import { Clock, Users, CheckCircle2, TrendingUp, TrendingDown, Calendar, Plus, ChevronRight, BarChart3, Info, RotateCw } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PremiumSelect } from '@/components/ui/premium-select'
import { useMeetingStore } from '../store/meetingStore'
import { useTaskStore } from '../store/taskStore'
import { useMOMArchiveStore } from '../store/momArchiveStore'
import { useScheduledMeetingStore } from '../store/scheduledMeetingStore'
import { useSettingsStore } from '../store/settingsStore'
import { useSyncStore } from '../store/syncStore'
import { triggerSync } from '../utils/syncEngine'
import { createMeeting } from '../utils/zohoMeetingClient'
import { toast } from 'sonner'

// Styling Constants
const TICK = { fill: '#64748b', fontSize: 10, fontFamily: "'DM Sans', sans-serif" }
const GRID = 'rgba(148,163,184,0.08)'

function findRelatedMOM(meeting: any, moms: any[]) {
  const meetingDate = new Date(meeting.startedAt ?? meeting.createdAt).toLocaleDateString()
  const meetingTitle = (meeting.title || '').toLowerCase()
  return moms.find(record => {
    if (!record) return false
    const recordDate = record.meetingDate ? new Date(record.meetingDate).toLocaleDateString() : ''
    const recordTitle = (record.title || '').toLowerCase()
    return (recordDate && recordDate === meetingDate)
      || (recordTitle && meetingTitle && recordTitle.includes(meetingTitle))
      || (recordTitle && meetingTitle && meetingTitle.includes(recordTitle))
  })
}

interface AnalyticsPageProps {
  onSelectMeeting?: (id: string) => void
  onViewAllMeetings?: () => void
}

// Sparkline helper component
function Sparkline({ data, color = '#3B82F6' }: { data: number[]; color?: string }) {
  if (!data || data.length === 0) return null
  const max = Math.max(...data)
  const min = Math.min(...data)
  const range = max - min === 0 ? 1 : max - min
  
  // Normalize points to a 100x30 view box
  const points = data.map((val, idx) => {
    const x = (idx / (data.length - 1)) * 100
    const y = 30 - ((val - min) / range) * 26 - 2 // leave padding
    return `${x},${y}`
  }).join(' ')

  const fillPoints = `0,30 ${points} 100,30`

  return (
    <svg className="w-20 h-8 shrink-0 overflow-visible" viewBox="0 0 100 30">
      <defs>
        <linearGradient id={`sparkline-grad-${color}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.2} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <polygon points={fillPoints} fill={`url(#sparkline-grad-${color})`} />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  )
}

// Initials Avatar Stack helper component
function AvatarStack({ speakers }: { speakers: string[] }) {
  if (!speakers || speakers.length === 0) return null
  
  const visibleSpeakers = speakers.slice(0, 3)
  const remainingCount = speakers.length - visibleSpeakers.length
  
  return (
    <div className="flex -space-x-2 overflow-hidden shrink-0">
      {visibleSpeakers.map((speaker, idx) => {
        const initials = speaker
          .split(' ')
          .map(n => n[0])
          .join('')
          .toUpperCase()
          .slice(0, 2)
        
        const bgColors = [
          'bg-blue-500 text-white',
          'bg-teal-500 text-white',
          'bg-purple-500 text-white',
          'bg-indigo-500 text-white',
        ]
        const bgColor = bgColors[idx % bgColors.length]
        
        return (
          <div
            key={idx}
            className={`inline-flex items-center justify-center h-6 w-6 rounded-full border border-background ${bgColor} text-[9px] font-bold`}
            title={speaker}
          >
            {initials || '?'}
          </div>
        )
      })}
      {remainingCount > 0 && (
        <div className="inline-flex items-center justify-center h-6 w-6 rounded-full border border-background bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-[9px] font-bold">
          +{remainingCount}
        </div>
      )}
    </div>
  )
}

export default function AnalyticsPage({ onSelectMeeting, onViewAllMeetings }: AnalyticsPageProps) {
  const meetings = useMeetingStore(s => s.meetings)
  const isSyncing = useSyncStore(s => s.isSyncing)
  const tasks = useTaskStore(s => s.tasks)
  const moms = useMOMArchiveStore(s => s.moms)
  
  const [dateRange, setDateRange] = useState<'7days' | '30days' | '90days' | 'all'>('30days')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [showAllSpeakers, setShowAllSpeakers] = useState(false)

  useEffect(() => {
    triggerSync().catch(err => console.error('Failed to trigger sync on Analytics mount:', err))
  }, [])

  // Calculations for current and previous periods for trend tracking
  const now = Date.now()
  const currentPeriodMs = useMemo(() => {
    switch (dateRange) {
      case '7days': return 7 * 24 * 60 * 60 * 1000
      case '30days': return 30 * 24 * 60 * 60 * 1000
      case '90days': return 90 * 24 * 60 * 60 * 1000
      default: return Number.MAX_SAFE_INTEGER
    }
  }, [dateRange])

  const filteredMeetings = useMemo(() => {
    if (dateRange === 'all') return meetings
    const cutoff = now - currentPeriodMs
    return meetings.filter(m => (m.startedAt ?? m.createdAt) >= cutoff)
  }, [meetings, dateRange, currentPeriodMs])

  const previousMeetings = useMemo(() => {
    if (dateRange === 'all') return []
    const cutoffStart = now - currentPeriodMs * 2
    const cutoffEnd = now - currentPeriodMs
    return meetings.filter(m => {
      const t = m.startedAt ?? m.createdAt
      return t >= cutoffStart && t < cutoffEnd
    })
  }, [meetings, dateRange, currentPeriodMs])

  // Total recording time (s)
  const totalDuration = useMemo(() => filteredMeetings.reduce((s, m) => s + m.durationSeconds, 0), [filteredMeetings])
  const prevTotalDuration = useMemo(() => previousMeetings.reduce((s, m) => s + m.durationSeconds, 0), [previousMeetings])

  // Avg duration
  const avgDuration = useMemo(() => filteredMeetings.length ? totalDuration / filteredMeetings.length : 0, [filteredMeetings, totalDuration])
  const prevAvgDuration = useMemo(() => previousMeetings.length ? prevTotalDuration / previousMeetings.length : 0, [previousMeetings, prevTotalDuration])

  // Completed items in period
  const completedTasks = useMemo(() => {
    if (dateRange === 'all') return tasks.filter(t => t.status === 'completed')
    const cutoff = now - currentPeriodMs
    return tasks.filter(t => t.status === 'completed' && (t.completedAt ?? t.createdAt) >= cutoff)
  }, [tasks, dateRange, currentPeriodMs])

  const prevCompletedTasks = useMemo(() => {
    if (dateRange === 'all') return []
    const cutoffStart = now - currentPeriodMs * 2
    const cutoffEnd = now - currentPeriodMs
    return tasks.filter(t => t.status === 'completed' && (t.completedAt ?? t.createdAt) >= cutoffStart && (t.completedAt ?? t.createdAt) < cutoffEnd)
  }, [tasks, dateRange, currentPeriodMs])

  // Trends
  const meetingsTrend = useMemo(() => getTrend(filteredMeetings.length, previousMeetings.length), [filteredMeetings, previousMeetings])
  const durationTrend = useMemo(() => getTrend(totalDuration, prevTotalDuration), [totalDuration, prevTotalDuration])
  const avgDurationTrend = useMemo(() => getTrend(avgDuration, prevAvgDuration), [avgDuration, prevAvgDuration])
  const tasksTrend = useMemo(() => getTrend(completedTasks.length, prevCompletedTasks.length), [completedTasks, prevCompletedTasks])

  function getTrend(curr: number, prev: number) {
    if (dateRange === 'all') return 0
    if (prev === 0) return 0
    return Math.round(((curr - prev) / prev) * 100)
  }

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

  // 8-week partition analysis for Sparklines & Actions charts
  const weekBuckets = useMemo(() => {
    const buckets = Array.from({ length: 8 }, (_, i) => {
      const ref = new Date(now)
      ref.setDate(ref.getDate() - (7 - i) * 7)
      const refMon = getMonday(ref)
      const end = new Date(refMon)
      end.setDate(refMon.getDate() + 7)
      return {
        start: refMon.getTime(),
        end: end.getTime(),
        label: weekLabel(refMon),
        meetings: [] as typeof meetings,
        completedTasksCount: 0,
        createdTasksCount: 0,
      }
    })

    meetings.forEach(m => {
      const t = m.startedAt ?? m.createdAt
      const b = buckets.find(b => t >= b.start && t < b.end)
      if (b) b.meetings.push(m)
    })

    tasks.forEach(t => {
      // Created
      const bCreated = buckets.find(b => t.createdAt >= b.start && t.createdAt < b.end)
      if (bCreated) bCreated.createdTasksCount++

      // Completed
      if (t.status === 'completed') {
        const compTime = t.completedAt ?? t.createdAt
        const bComp = buckets.find(b => compTime >= b.start && compTime < b.end)
        if (bComp) bComp.completedTasksCount++
      }
    })

    return buckets.map(b => {
      const meetingsCount = b.meetings.length
      const totalDuration = b.meetings.reduce((sum, m) => sum + m.durationSeconds, 0)
      const avgDuration = meetingsCount > 0 ? totalDuration / meetingsCount : 0
      const totalSpeakers = b.meetings.reduce((sum, m) => sum + (m.speakers?.length || 0), 0)
      const avgParticipants = meetingsCount > 0 ? totalSpeakers / meetingsCount : 0
      return {
        label: b.label,
        meetingsCount,
        totalDuration,
        avgDuration,
        avgParticipants,
        completedTasks: b.completedTasksCount,
        createdTasks: b.createdTasksCount,
      }
    })
  }, [meetings, tasks])

  // 8 Weeks meeting frequency for BarChart (incorporating moving average)
  const weekFreqWithMA = useMemo(() => {
    return weekBuckets.map((w, idx) => {
      const startIdx = Math.max(0, idx - 3)
      const subset = weekBuckets.slice(startIdx, idx + 1)
      const sum = subset.reduce((acc, curr) => acc + curr.meetingsCount, 0)
      const ma = Number((sum / subset.length).toFixed(1))
      return {
        week: w.label,
        meetings: w.meetingsCount,
        movingAverage: ma
      }
    })
  }, [weekBuckets])

  const maxWeekMeetings = useMemo(() => Math.max(...weekFreqWithMA.map(w => w.meetings), 1), [weekFreqWithMA])

  // MOM Generation Rate Calculations
  const meetingsWithMOM = useMemo(() => {
    return filteredMeetings.filter(m => !!findRelatedMOM(m, moms))
  }, [filteredMeetings, moms])

  const momGenerationRate = useMemo(() => {
    return filteredMeetings.length ? Math.round((meetingsWithMOM.length / filteredMeetings.length) * 100) : 0
  }, [filteredMeetings, meetingsWithMOM])

  // Average Participants calculation
  const avgParticipants = useMemo(() => {
    const total = filteredMeetings.reduce((s, m) => s + (m.speakers?.length || 0), 0)
    return filteredMeetings.length ? Number((total / filteredMeetings.length).toFixed(1)) : 0
  }, [filteredMeetings])

  // Meeting focus type breakdown donut
  const enrichedMeetingTypeBreakdown = useMemo(() => {
    const counts = { General: 0, Requirement: 0, Sprint: 0, Client: 0 }
    const durations = { General: 0, Requirement: 0, Sprint: 0, Client: 0 }
    
    filteredMeetings.forEach(m => {
      const type = m.meetingType || 'general'
      let cat: 'General' | 'Requirement' | 'Sprint' | 'Client' = 'General'
      if (type === 'requirement_gathering') cat = 'Requirement'
      else if (type === 'sprint_review' || type === 'internal_standup') cat = 'Sprint'
      else if (type === 'client_review') cat = 'Client'
      
      counts[cat]++
      durations[cat] += m.durationSeconds
    })
    
    const total = filteredMeetings.length || 1
    
    return [
      { name: 'General', value: counts.General, color: '#3B82F6', pct: Math.round((counts.General / total) * 100), avgDur: counts.General ? durations.General / counts.General : 0 },
      { name: 'Requirement', value: counts.Requirement, color: '#10B981', pct: Math.round((counts.Requirement / total) * 100), avgDur: counts.Requirement ? durations.Requirement / counts.Requirement : 0 },
      { name: 'Sprint', value: counts.Sprint, color: '#8B5CF6', pct: Math.round((counts.Sprint / total) * 100), avgDur: counts.Sprint ? durations.Sprint / counts.Sprint : 0 },
      { name: 'Client', value: counts.Client, color: '#F59E0B', pct: Math.round((counts.Client / total) * 100), avgDur: counts.Client ? durations.Client / counts.Client : 0 },
    ].filter(d => d.value > 0)
  }, [filteredMeetings])

  // Action Items Velocity lines (Created vs Completed over last 8 weeks)
  const actionItemVelocity = useMemo(() => {
    return weekBuckets.map(w => ({
      week: w.label,
      Created: w.createdTasks,
      Completed: w.completedTasks,
    }))
  }, [weekBuckets])

  // Sessions by Platform (Horizontal bar chart)
  const platformBreakdown = useMemo(() => {
    const counts: Record<string, number> = {
      'Google Meet': 0,
      'Zoho Meeting': 0,
      'Zoom': 0,
      'Teams': 0,
      'Other / Manual': 0,
    }

    filteredMeetings.forEach(m => {
      const p = m.platform || 'Other / Manual'
      if (p.toLowerCase().includes('meet')) {
        if (p.toLowerCase().includes('zoho')) counts['Zoho Meeting']++
        else counts['Google Meet']++
      } else if (p.toLowerCase().includes('zoom')) {
        counts['Zoom']++
      } else if (p.toLowerCase().includes('teams')) {
        counts['Teams']++
      } else if (p.toLowerCase().includes('zoho')) {
        counts['Zoho Meeting']++
      } else {
        counts['Other / Manual']++
      }
    })

    return Object.entries(counts)
      .map(([platform, count]) => ({ platform, count }))
      .sort((a, b) => b.count - a.count)
  }, [filteredMeetings])

  // Enriched Leaderboard
  const leaderboardEnriched = useMemo(() => {
    const map = new Map<string, { totalMeetings: Set<string>; totalSpeakDuration: number; lastSeen: number }>()

    filteredMeetings.forEach(m => {
      const mDate = m.startedAt ?? m.createdAt
      m.segments.forEach(s => {
        if (!s.speakerName) return
        
        // Hide unidentified generic speaker patterns
        const isUnresolved = /^speaker\s+\d+$/i.test(s.speakerName.trim())
        if (isUnresolved) return

        const prev = map.get(s.speakerName) ?? { totalMeetings: new Set<string>(), totalSpeakDuration: 0, lastSeen: 0 }
        prev.totalMeetings.add(m.id)
        prev.totalSpeakDuration += (s.duration || 0)
        if (mDate > prev.lastSeen) {
          prev.lastSeen = mDate
        }
        map.set(s.speakerName, prev)
      })
    })

    // Count generic unresolved speakers
    const unresolvedSpeakers = new Set<string>()
    filteredMeetings.forEach(m => {
      m.segments.forEach(s => {
        if (s.speakerName && /^speaker\s+\d+$/i.test(s.speakerName.trim())) {
          unresolvedSpeakers.add(s.speakerName.trim().toLowerCase())
        }
      })
    })

    // Action items per speaker mapping
    const speakerTasksMap = new Map<string, number>()
    moms.forEach(m => {
      m.mom.action_items?.forEach(ai => {
        if (!ai.owner) return
        const name = ai.owner.trim()
        speakerTasksMap.set(name, (speakerTasksMap.get(name) || 0) + 1)
      })
    })

    const list = Array.from(map.entries()).map(([name, data]) => {
      const totalDur = filteredMeetings.reduce((s, m) => {
        if (data.totalMeetings.has(m.id)) {
          return s + m.segments.reduce((acc, curr) => acc + (curr.duration || 0), 0)
        }
        return s
      }, 0) || 1
      const avgPct = Math.round((data.totalSpeakDuration / totalDur) * 100)

      let assignedCount = 0
      speakerTasksMap.forEach((count, sName) => {
        if (sName.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(sName.toLowerCase())) {
          assignedCount += count
        }
      })

      return {
        name,
        meetingsCount: data.totalMeetings.size,
        avgTalkTime: Math.min(100, avgPct),
        actionItemsAssigned: assignedCount,
        totalTime: data.totalSpeakDuration,
        lastSeen: data.lastSeen,
      }
    }).sort((a, b) => b.totalTime - a.totalTime)

    return {
      leaderboard: list,
      hiddenSpeakerCount: unresolvedSpeakers.size
    }
  }, [filteredMeetings, moms])

  // Heatmap Contribution Calendar: 26 weeks ending at the current week's Saturday
  const heatmapData = useMemo(() => {
    const today = new Date(now)
    const currentDay = today.getDay()
    
    // Start date is Sunday of 25 weeks ago
    const startDate = new Date(today)
    startDate.setDate(today.getDate() - currentDay - 25 * 7)
    startDate.setHours(0, 0, 0, 0)
    
    const weeks: { date: Date; count: number }[][] = []
    
    const meetingDateMap = new Map<string, number>()
    meetings.forEach(m => {
      const d = new Date(m.startedAt ?? m.createdAt)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      meetingDateMap.set(key, (meetingDateMap.get(key) || 0) + 1)
    })
    
    const tempDate = new Date(startDate)
    for (let w = 0; w < 26; w++) {
      const weekDays: { date: Date; count: number }[] = []
      for (let d = 0; d < 7; d++) {
        const key = `${tempDate.getFullYear()}-${String(tempDate.getMonth() + 1).padStart(2, '0')}-${String(tempDate.getDate()).padStart(2, '0')}`
        weekDays.push({
          date: new Date(tempDate),
          count: meetingDateMap.get(key) || 0
        })
        tempDate.setDate(tempDate.getDate() + 1)
      }
      weeks.push(weekDays)
    }
    
    return weeks
  }, [meetings])

  // Custom Tooltip component for frequency bar chart
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-card border border-border p-3 rounded-xl shadow-lg text-xs space-y-1">
          <p className="font-bold text-foreground font-heading">{label}</p>
          <p className="text-primary font-medium">Meetings: <span className="font-bold">{payload[0].value}</span></p>
          {payload[1] && (
            <p className="text-purple-600 dark:text-purple-400 font-medium">4-Wk MA: <span className="font-bold">{payload[1].value}</span></p>
          )}
        </div>
      )
    }
    return null
  }

  const shownSpeakers = showAllSpeakers 
    ? leaderboardEnriched.leaderboard 
    : leaderboardEnriched.leaderboard.slice(0, 5)

  return (
    <div className="page-shell flex h-full flex-col overflow-hidden bg-[#F8FAFF] dark:bg-[#0B1729]">
      {isSyncing && <div className="sync-progress-bar shrink-0" />}
      {/* Sticky top action bar */}
      <header className="glass sticky top-0 z-10 shrink-0 border-b border-border/50 px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="panel-title text-2xl font-bold tracking-tight text-foreground/90 font-heading flex items-center gap-2">
            Analytics
            {isSyncing && (
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[#00D4AA]/20 bg-[#00D4AA]/5 text-[#00D4AA] text-[9px] font-black tracking-widest uppercase animate-pulse">
                <RotateCw className="h-2.5 w-2.5 animate-spin" />
                Syncing...
              </span>
            )}
          </h1>
          <p className="text-sm text-muted-foreground/80 font-sans">Meeting intelligence overview</p>
        </div>
        <div className="flex items-center gap-3">
          <PremiumSelect
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as any)}
            size="sm"
            className="w-[130px]"
          >
            <option value="7days">Last 7 days</option>
            <option value="30days">Last 30 days</option>
            <option value="90days">Last 90 days</option>
            <option value="all">All time</option>
          </PremiumSelect>
          <Button
            onClick={() => setIsModalOpen(true)}
            size="sm"
            className="rounded-xl bg-[linear-gradient(135deg,rgba(59,130,246,0.9),rgba(13,148,136,0.85))] font-medium text-white hover:scale-105 hover:shadow-soft transition-all duration-200"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Schedule Meeting
          </Button>
        </div>
      </header>

      {/* Main scrollable page area */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="w-full space-y-8 px-6 py-6 pb-12">
          {meetings.length === 0 ? (
            <div className="premium-glass flex flex-col items-center justify-center py-20 text-center rounded-3xl border border-dashed border-border/60 bg-background/30 max-w-md mx-auto my-12">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-soft mb-5">
                <BarChart3 className="h-8 w-8" />
              </div>
              <h3 className="text-lg font-semibold text-foreground/90 mb-1 font-heading">No meeting intelligence</h3>
              <p className="text-sm text-muted-foreground/70 max-w-[280px] font-sans">
                Record a meeting to automatically unlock live dashboards, speaker talk times, and trends.
              </p>
            </div>
          ) : (
            <>
              {/* KPI Cards Grid */}
              <div className="grid gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                {/* Metric Card 1 */}
                <MetricCard
                  icon={Calendar}
                  label="Total Meetings"
                  value={String(filteredMeetings.length)}
                  trend={meetingsTrend}
                  sub={dateRange === 'all' ? 'Across history' : previousMeetings.length === 0 ? 'No prior data' : 'Vs. previous period'}
                  color="#3B82F6"
                  sparklineData={weekBuckets.map(b => b.meetingsCount)}
                />
                
                {/* Metric Card 2 */}
                <MetricCard
                  icon={Clock}
                  label="Total Recording Time"
                  value={fmtDuration(totalDuration)}
                  trend={durationTrend}
                  sub={dateRange === 'all' ? 'All recordings' : prevTotalDuration === 0 ? 'No prior data' : 'Vs. previous period'}
                  color="#0D9488"
                  sparklineData={weekBuckets.map(b => b.totalDuration)}
                />
                
                {/* Metric Card 3 */}
                <MetricCard
                  icon={Users}
                  label="Avg. Meeting Duration"
                  value={fmtDuration(Math.round(avgDuration))}
                  trend={avgDurationTrend}
                  sub={dateRange === 'all' ? 'Overall average' : prevAvgDuration === 0 ? 'No prior data' : 'Vs. previous period'}
                  color="#7C3AED"
                  sparklineData={weekBuckets.map(b => b.avgDuration)}
                />

                {/* Metric Card 4 */}
                <MetricCard
                  icon={CheckCircle2}
                  label="Action Items Completed"
                  value={String(completedTasks.length)}
                  trend={tasksTrend}
                  sub={dateRange === 'all' ? 'All finished' : prevCompletedTasks.length === 0 ? 'No prior data' : 'Vs. previous period'}
                  color="#059669"
                  sparklineData={weekBuckets.map(b => b.completedTasks)}
                />

                {/* Metric Card 5 (Progress bar style) */}
                <ProgressMetricCard
                  icon={BarChart3}
                  label="MOM Generation Rate"
                  value={`${momGenerationRate}%`}
                  progress={momGenerationRate}
                  sub={`${meetingsWithMOM.length} of ${filteredMeetings.length} meetings generating MOM`}
                  color="#6366F1"
                />

                {/* Metric Card 6 */}
                <MetricCard
                  icon={Users}
                  label="Avg. Participants"
                  value={String(avgParticipants)}
                  trend={0}
                  sub="Avg. active speakers per meeting"
                  color="#F59E0B"
                  sparklineData={weekBuckets.map(b => b.avgParticipants)}
                />
              </div>

              {/* Chart Row 1 */}
              <div className="grid gap-6 grid-cols-1 xl:grid-cols-2">
                {/* Weekly Meeting frequency */}
                <div className="premium-glass p-6 rounded-3xl flex flex-col bg-card border border-border/60">
                  <div className="mb-4">
                    <h2 className="text-base font-semibold text-foreground/90 font-heading">Meeting Frequency</h2>
                    <p className="text-xs text-muted-foreground font-sans">
                      {filteredMeetings.length} meeting{filteredMeetings.length !== 1 ? 's' : ''} this period
                    </p>
                  </div>
                  <div className="w-full h-[260px] relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={weekFreqWithMA} margin={{ top: 10, right: 10, left: -24, bottom: 0 }}>
                        <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={GRID} />
                        <XAxis dataKey="week" tick={TICK} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} domain={[0, Math.max(maxWeekMeetings + 1, 4)]} tick={TICK} axisLine={false} tickLine={false} />
                        <Tooltip content={<CustomTooltip />} />
                        <Bar
                          dataKey="meetings"
                          name="Meetings"
                          fill="#3B82F6"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={40}
                        />
                        <Line
                          type="monotone"
                          dataKey="movingAverage"
                          name="4-Wk Moving Avg"
                          stroke="#7C3AED"
                          strokeWidth={2}
                          dot={{ r: 2, fill: '#7C3AED' }}
                          activeDot={{ r: 4 }}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Meeting type breakdown donut */}
                <div className="premium-glass p-6 rounded-3xl flex flex-col bg-card border border-border/60">
                  <div className="mb-4">
                    <h2 className="text-base font-semibold text-foreground/90 font-heading">Meeting Type</h2>
                    <p className="text-xs text-muted-foreground font-sans">Distribution by meeting focus category</p>
                  </div>
                  {enrichedMeetingTypeBreakdown.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground py-16 font-sans">
                      No meeting focus type classification found.
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col sm:flex-row items-center justify-between gap-6">
                      <div className="w-[140px] h-[140px] shrink-0 flex items-center justify-center">
                        <PieChart width={140} height={140}>
                          <Pie
                            data={enrichedMeetingTypeBreakdown}
                            innerRadius={42}
                            outerRadius={56}
                            paddingAngle={3}
                            dataKey="value"
                          >
                            {enrichedMeetingTypeBreakdown.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12 }}
                          />
                        </PieChart>
                      </div>
                      <div className="flex-1 w-full overflow-x-auto">
                        <table className="w-full text-xs text-left font-sans">
                          <thead>
                            <tr className="border-b border-border/60 text-muted-foreground font-semibold">
                              <th className="pb-2">Type</th>
                              <th className="pb-2 text-right">Count</th>
                              <th className="pb-2 text-right">%</th>
                              <th className="pb-2 text-right">Avg. Duration</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/40">
                            {enrichedMeetingTypeBreakdown.map((item, idx) => (
                              <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/10">
                                <td className="py-2 flex items-center gap-2">
                                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                                  <span className="font-semibold text-foreground/80">{item.name}</span>
                                </td>
                                <td className="py-2 text-right text-foreground/75 font-semibold">{item.value}</td>
                                <td className="py-2 text-right text-foreground/60">{item.pct}%</td>
                                <td className="py-2 text-right text-foreground/60">{fmtDuration(Math.round(item.avgDur))}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Chart Row 2 */}
              <div className="grid gap-6 grid-cols-1 xl:grid-cols-2">
                {/* Action Items Created vs Completed */}
                <div className="premium-glass p-6 rounded-3xl flex flex-col bg-card border border-border/60">
                  <div className="mb-4">
                    <h2 className="text-base font-semibold text-foreground/90 font-heading">Action Item Velocity</h2>
                    <p className="text-xs text-muted-foreground font-sans">Created vs Completed tasks weekly (last 8 weeks)</p>
                  </div>
                  <div className="w-full h-[260px] relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={actionItemVelocity} margin={{ top: 10, right: 10, left: -24, bottom: 0 }}>
                        <CartesianGrid vertical={false} strokeDasharray="3 3" stroke={GRID} />
                        <XAxis dataKey="week" tick={TICK} axisLine={false} tickLine={false} />
                        <YAxis allowDecimals={false} tick={TICK} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12 }}
                          labelStyle={{ fontFamily: "'Sora', sans-serif", fontWeight: 'bold' }}
                        />
                        <Line type="monotone" dataKey="Created" stroke="#3B82F6" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                        <Line type="monotone" dataKey="Completed" stroke="#10B981" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Sessions by Platform */}
                <div className="premium-glass p-6 rounded-3xl flex flex-col bg-card border border-border/60">
                  <div className="mb-4">
                    <h2 className="text-base font-semibold text-foreground/90 font-heading">Sessions by Platform</h2>
                    <p className="text-xs text-muted-foreground font-sans">Meeting distribution across communications tech</p>
                  </div>
                  <div className="w-full h-[260px] relative">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        layout="vertical"
                        data={platformBreakdown}
                        margin={{ top: 10, right: 20, left: 10, bottom: 5 }}
                      >
                        <CartesianGrid horizontal={false} strokeDasharray="3 3" stroke={GRID} />
                        <XAxis type="number" tick={TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                        <YAxis dataKey="platform" type="category" tick={TICK} axisLine={false} tickLine={false} width={80} />
                        <Tooltip
                          contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12 }}
                          labelStyle={{ fontFamily: "'Sora', sans-serif", fontWeight: 'bold' }}
                        />
                        <Bar dataKey="count" name="Sessions" fill="#3B82F6" radius={[0, 4, 4, 0]} maxBarSize={20} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Heatmap Section */}
              <div className="premium-glass p-6 rounded-3xl bg-card border border-border/60">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-foreground/90 font-heading">Meeting Activity Heatmap</h2>
                    <p className="text-xs text-muted-foreground font-sans">Grid tracker showing call frequency over the past 6 months</p>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-semibold">
                    <span>Less</span>
                    <div className="w-2.5 h-2.5 rounded-sm bg-slate-100 dark:bg-slate-800" />
                    <div className="w-2.5 h-2.5 rounded-sm bg-[#BFDBFE] dark:bg-blue-900/60" />
                    <div className="w-2.5 h-2.5 rounded-sm bg-[#93C5FD] dark:bg-blue-700/60" />
                    <div className="w-2.5 h-2.5 rounded-sm bg-[#3B82F6] dark:bg-blue-500" />
                    <span>More</span>
                  </div>
                </div>

                <div className="flex gap-[3px] text-[9px] text-muted-foreground/60 mb-1 select-none pl-6 overflow-hidden">
                  {heatmapData.map((week, idx) => {
                    const showLabel = idx === 0 || (week[0].date.getDate() <= 7 && week[0].date.getMonth() !== heatmapData[idx - 1]?.[0].date.getMonth())
                    return (
                      <div key={idx} className="w-3.5 shrink-0 text-center font-medium">
                        {showLabel ? week[0].date.toLocaleDateString('en-US', { month: 'short' }) : ''}
                      </div>
                    )
                  })}
                </div>

                <div className="flex items-start">
                  {/* Day labels column */}
                  <div className="flex flex-col gap-[3px] pr-2 text-[9px] text-muted-foreground/60 select-none pt-[2px]">
                    <span className="h-3.5 flex items-center">Sun</span>
                    <span className="h-3.5 flex items-center"></span>
                    <span className="h-3.5 flex items-center">Tue</span>
                    <span className="h-3.5 flex items-center"></span>
                    <span className="h-3.5 flex items-center">Thu</span>
                    <span className="h-3.5 flex items-center"></span>
                    <span className="h-3.5 flex items-center">Sat</span>
                  </div>
                  
                  {/* Weeks columns */}
                  <div className="flex-1 flex gap-[3px] overflow-x-auto pb-2 scrollbar-thin">
                    {heatmapData.map((week, wIdx) => (
                      <div key={wIdx} className="flex flex-col gap-[3px] shrink-0">
                        {week.map((day, dIdx) => {
                          const count = day.count
                          let bg = 'bg-slate-100 dark:bg-slate-800'
                          if (count === 1) bg = 'bg-[#BFDBFE] dark:bg-blue-900/40'
                          else if (count === 2) bg = 'bg-[#93C5FD] dark:bg-blue-700/60'
                          else if (count >= 3) bg = 'bg-[#3B82F6] dark:bg-blue-500'
                          
                          const dateStr = day.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                          const tooltipText = `${count} meeting${count !== 1 ? 's' : ''} on ${dateStr}`
                          
                          return (
                            <div
                              key={dIdx}
                              className={`w-3.5 h-3.5 rounded-sm ${bg} hover:ring-1 hover:ring-primary/50 transition-all cursor-pointer`}
                              title={tooltipText}
                            />
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Leaderboard and Recent Stream Grid */}
              <div className="grid gap-6 grid-cols-1 xl:grid-cols-[1.1fr_0.9fr]">
                {/* Speakers leaderboard */}
                <div className="premium-glass p-6 rounded-3xl bg-card border border-border/60 flex flex-col justify-between">
                  <div>
                    <div className="mb-4">
                      <h2 className="text-base font-semibold text-foreground/90 font-heading">Talk Time Leaderboard</h2>
                      <p className="text-xs text-muted-foreground font-sans">Top active contributors in meeting discussions</p>
                    </div>
                    {leaderboardEnriched.leaderboard.length === 0 ? (
                      <div className="text-center py-10 text-xs text-muted-foreground font-sans">
                        No speakers data captured in this period.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs font-sans">
                          <thead>
                            <tr className="border-b border-border/40 text-muted-foreground font-medium">
                              <th className="pb-3 pr-2">Rank</th>
                              <th className="pb-3 pr-2">Speaker</th>
                              <th className="pb-3 text-center">Meetings</th>
                              <th className="pb-3 text-center">Avg. Talk Share</th>
                              <th className="pb-3 text-center">Last Seen</th>
                              <th className="pb-3 text-center">Action Items</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/30">
                            {shownSpeakers.map((s, idx) => {
                              const lastSeenStr = s.lastSeen 
                                ? new Date(s.lastSeen).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }) 
                                : 'Never'
                              
                              return (
                                <tr key={idx} className="group hover:bg-slate-50 dark:hover:bg-slate-800/10 transition-colors">
                                  <td className="py-3 text-muted-foreground/80 font-bold font-heading">{idx + 1}</td>
                                  <td className="py-3 flex items-center gap-2.5 font-medium text-foreground/80">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-[11px] font-bold text-primary shrink-0">
                                      {s.name[0]?.toUpperCase() || '?'}
                                    </span>
                                    <span className="truncate max-w-[120px]" title={s.name}>{s.name}</span>
                                  </td>
                                  <td className="py-3 text-center font-semibold text-foreground/75">{s.meetingsCount}</td>
                                  <td className="py-3 text-center">
                                    <div className="flex items-center justify-center gap-2">
                                      <div className="w-16 bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden shrink-0">
                                        <div className="bg-[#3B82F6] h-full" style={{ width: `${s.avgTalkTime}%` }} />
                                      </div>
                                      <span className="font-semibold text-foreground/80 w-6 text-right">{s.avgTalkTime}%</span>
                                    </div>
                                  </td>
                                  <td className="py-3 text-center text-muted-foreground/80 font-semibold">{lastSeenStr}</td>
                                  <td className="py-3 text-center">
                                    <Badge variant="secondary" className="bg-primary/8 border border-primary/10 text-primary rounded-full px-2 py-0">
                                      {s.actionItemsAssigned}
                                    </Badge>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                  
                  <div className="mt-4 pt-2 border-t border-border/40">
                    {leaderboardEnriched.hiddenSpeakerCount > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-500 font-medium font-sans">
                        <Info className="h-3 w-3 shrink-0" />
                        <span>
                          {leaderboardEnriched.hiddenSpeakerCount} unidentified speaker{leaderboardEnriched.hiddenSpeakerCount > 1 ? 's' : ''} hidden — add names during meeting setup.
                        </span>
                      </div>
                    )}
                    {leaderboardEnriched.leaderboard.length > 5 && (
                      <button
                        onClick={() => setShowAllSpeakers(!showAllSpeakers)}
                        className="text-xs font-semibold text-primary hover:underline mt-2 inline-block font-heading"
                      >
                        {showAllSpeakers ? 'Show top contributors only' : `View all ${leaderboardEnriched.leaderboard.length} speakers`}
                      </button>
                    )}
                  </div>
                </div>

                {/* Recent Meetings Timeline Stream */}
                <div className="premium-glass p-6 rounded-3xl bg-card border border-border/60 flex flex-col justify-between">
                  <div>
                    <div className="mb-6 flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-semibold text-foreground/90 font-heading">Recent Sessions</h2>
                        <p className="text-xs text-muted-foreground font-sans">Chronological audit stream of latest recorded calls</p>
                      </div>
                    </div>
                    {filteredMeetings.length === 0 ? (
                      <div className="text-center py-10 text-xs text-muted-foreground font-sans">
                        No meetings recorded in this period.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {filteredMeetings.slice(0, 5).map((m) => {
                          const hasMOM = !!findRelatedMOM(m, moms)
                          const dateObj = new Date(m.startedAt ?? m.createdAt)
                          const timeStr = dateObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
                          const dateStr = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

                          // Standardized theme classification badge color mapping
                          const getBadgeColor = (type?: string) => {
                            if (type === 'requirement_gathering') return 'border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-teal-400'
                            if (type === 'sprint_review' || type === 'internal_standup') return 'border-purple-500/20 bg-purple-500/10 text-purple-600 dark:text-purple-400'
                            if (type === 'client_review') return 'border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            return 'border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                          }

                          const formattedTypeName = (type?: string) => {
                            if (!type) return 'General'
                            return type.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
                          }

                          return (
                            <div
                              key={m.id}
                              onClick={() => onSelectMeeting?.(m.id)}
                              className="group relative flex items-center gap-4 cursor-pointer hover:translate-x-0.5 transition-transform"
                            >
                              {/* Left Avatar Stack replacing participant count text */}
                              <AvatarStack speakers={m.speakers || []} />

                              {/* Main Content Card */}
                              <div className="flex-1 min-w-0 p-3 rounded-2xl border border-border/50 bg-[#F8FAFF] dark:bg-[#0d1c30] group-hover:border-primary/40 group-hover:bg-[#FFFFFF] dark:group-hover:bg-slate-900 transition-all duration-200 flex items-center justify-between shadow-soft">
                                <div className="min-w-0 pr-2">
                                  <h4 className="truncate text-xs font-bold text-foreground/90 group-hover:text-primary transition-colors tracking-wide font-heading" title={m.title}>
                                    {m.title.length > 24 ? `${m.title.slice(0, 22)}...` : m.title}
                                  </h4>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 font-sans">
                                    <span className="text-[9px] font-medium text-muted-foreground/85">
                                      {dateStr} · {timeStr}
                                    </span>
                                    <span className="h-1 w-1 rounded-full bg-slate-300 dark:bg-slate-700 shrink-0" />
                                    <span className="text-[9px] font-medium text-muted-foreground/85">
                                      {fmtDuration(m.durationSeconds)}
                                    </span>
                                    <span className="h-1 w-1 rounded-full bg-slate-300 dark:bg-slate-700 shrink-0" />
                                    <Badge
                                      variant="outline"
                                      className={`text-[8px] font-bold tracking-wider px-1.5 py-0 rounded ${getBadgeColor(m.meetingType)}`}
                                    >
                                      {formattedTypeName(m.meetingType)}
                                    </Badge>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <Badge
                                    variant="outline"
                                    className={`rounded-full text-[9px] font-bold px-2.5 py-0.5 border font-sans ${
                                      hasMOM
                                        ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-500 shadow-soft'
                                        : 'border-slate-300/40 bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                    }`}
                                  >
                                    {hasMOM ? 'MOM Ready' : 'Pending'}
                                  </Badge>
                                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/45 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                  
                  {onViewAllMeetings && filteredMeetings.length > 5 && (
                    <div className="mt-6 pt-2 border-t border-border/40 text-right">
                      <button
                        onClick={onViewAllMeetings}
                        className="text-xs font-semibold text-primary hover:underline flex items-center justify-end ml-auto gap-0.5 font-heading"
                      >
                        View all sessions
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </ScrollArea>

      {/* Inline schedule meeting modal wrapper */}
      {isModalOpen && (
        <ScheduleMeetingOverlay onClose={() => setIsModalOpen(false)} />
      )}
    </div>
  )
}

function MetricCard({ icon: Icon, label, value, trend, sub, color, sparklineData }: {
  icon: any; label: string; value: string; trend?: number; sub?: string; color: string; sparklineData: number[]
}) {
  const isPositive = trend && trend > 0

  return (
    <div
      className="premium-glass relative overflow-hidden p-5 rounded-2xl border border-border/50 bg-card hover:shadow-md transition-all duration-200 flex items-stretch"
      style={{ borderLeftWidth: '4px', borderLeftColor: color }}
    >
      <div className="flex-1 flex flex-col justify-between space-y-3 min-w-0 pr-1">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-muted-foreground" style={{ color }} />
          <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider font-heading truncate">{label}</span>
        </div>
        <div>
          <h3 className="text-3xl font-bold tracking-tight text-foreground font-heading">{value}</h3>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-sans truncate">
          {trend !== undefined && trend !== 0 && (
            <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-bold ${
              isPositive
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-500'
                : 'bg-red-500/10 text-red-600 dark:text-red-500'
            }`}>
              {isPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {isPositive ? '+' : ''}{trend}%
            </span>
          )}
          <span className="truncate">{sub}</span>
        </div>
      </div>
      <div className="flex flex-col justify-center items-end pl-3 shrink-0">
        <Sparkline data={sparklineData} color={color} />
      </div>
    </div>
  )
}

function ProgressMetricCard({ icon: Icon, label, value, progress, sub, color }: {
  icon: any; label: string; value: string; progress: number; sub?: string; color: string
}) {
  return (
    <div
      className="premium-glass relative overflow-hidden p-5 rounded-2xl border border-border/50 bg-card hover:shadow-md transition-all duration-200 flex flex-col justify-between space-y-4"
      style={{ borderLeftWidth: '4px', borderLeftColor: color }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-muted-foreground" style={{ color }} />
          <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider font-heading truncate">{label}</span>
        </div>
      </div>
      <div>
        <h3 className="text-3xl font-bold tracking-tight text-foreground font-heading">{value}</h3>
      </div>
      <div className="space-y-1.5 font-sans">
        <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all duration-500" style={{ width: `${progress}%`, backgroundColor: color }} />
        </div>
        <p className="text-[10px] text-muted-foreground font-medium truncate">{sub}</p>
      </div>
    </div>
  )
}

// Sub-component overlay to schedule meetings on the dashboard
function ScheduleMeetingOverlay({ onClose }: { onClose: () => void }) {
  const addMeeting = useScheduledMeetingStore(s => s.addMeeting)
  const settings = useSettingsStore()

  const [topic, setTopic] = useState('')
  const [platform, setPlatform] = useState('Google Meet')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [duration, setDuration] = useState('30')
  const [customDuration, setCustomDuration] = useState('45')
  const [participantsText, setParticipantsText] = useState('')
  const [agenda, setAgenda] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!topic.trim()) {
      toast.error('Please enter a meeting topic')
      return
    }
    if (!date || !time) {
      toast.error('Please select date and time')
      return
    }

    setLoading(true)
    try {
      const startTimeDate = new Date(`${date}T${time}`)
      const selectedDuration = duration === 'custom' ? Number(customDuration) : Number(duration)

      let joinLink = 'https://meet.google.com/mock-link'
      const emails = participantsText
        .split(',')
        .map(e => e.trim())
        .filter(e => e.includes('@'))
      const attendeeList = emails.map(email => ({ name: email.split('@')[0], email }))

      if (platform === 'Zoho Meeting' && settings.zohoZsoid) {
        toast.loading('Creating in Zoho Meeting…', { id: 'zoho-create' })
        try {
          const zohoSess = await createMeeting(settings.zohoZsoid, {
            topic,
            startTime: startTimeDate,
            duration: selectedDuration,
            timezone: 'Asia/Kolkata',
            participants: emails,
          })
          joinLink = zohoSess.joinLink
          toast.success('Zoho Meeting created and synced!', { id: 'zoho-create' })
        } catch (err: any) {
          toast.error(err.message || 'Zoho creation failed. Falling back locally.', { id: 'zoho-create' })
          joinLink = 'https://meeting.zoho.in/mock-fallback'
        }
      } else {
        if (platform === 'Zoom') joinLink = 'https://zoom.us/j/999888777'
        else if (platform === 'Teams') joinLink = 'https://teams.microsoft.com/l/meetup-join/mock'
      }

      addMeeting({
        title: topic,
        description: agenda,
        startTime: startTimeDate.toISOString(),
        meetingLink: joinLink,
        platform: platform,
        attendees: attendeeList,
        durationMinutes: selectedDuration,
        agenda: agenda,
      } as any)

      toast.success('Meeting scheduled successfully!')
      onClose()
    } catch (err: any) {
      toast.error(err.message || 'Failed to schedule meeting')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="premium-glass w-full max-w-lg rounded-3xl border border-white/10 p-6 shadow-2xl relative animate-scale-up bg-card">
        <h3 className="text-lg font-bold text-foreground mb-4 font-heading">Quick Schedule Meeting</h3>
        <form onSubmit={handleSubmit} className="space-y-4 text-xs font-sans">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 font-heading">Meeting Title</label>
            <input
              type="text"
              required
              value={topic}
              onChange={e => setTopic(e.target.value)}
              placeholder="e.g. Sprint Alignment Meeting"
              className="w-full bg-slate-100/50 dark:bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:border-transparent"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 font-heading">Platform</label>
              <PremiumSelect
                value={platform}
                onChange={e => setPlatform(e.target.value)}
                className="w-full bg-slate-100/50 dark:bg-white/5 border border-border"
              >
                <option value="Google Meet">Google Meet</option>
                {settings.zohoZsoid && <option value="Zoho Meeting">Zoho Meeting</option>}
                <option value="Zoom">Zoom</option>
                <option value="Teams">Microsoft Teams</option>
                <option value="Manual">Other / Manual</option>
              </PremiumSelect>
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 font-heading">Duration</label>
              <PremiumSelect
                value={duration}
                onChange={e => setDuration(e.target.value)}
                className="w-full bg-slate-100/50 dark:bg-white/5 border border-border"
              >
                <option value="30">30 minutes</option>
                <option value="60">1 hour</option>
                <option value="90">1.5 hours</option>
                <option value="120">2 hours</option>
                <option value="custom">Custom minutes</option>
              </PremiumSelect>
            </div>
          </div>

          {duration === 'custom' && (
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 font-heading">Custom Duration (Minutes)</label>
              <input
                type="number"
                value={customDuration}
                onChange={e => setCustomDuration(e.target.value)}
                className="w-full bg-slate-100/50 dark:bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 font-heading">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full bg-slate-100/50 dark:bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 font-heading">Time</label>
              <input
                type="time"
                required
                value={time}
                onChange={e => setTime(e.target.value)}
                className="w-full bg-slate-100/50 dark:bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 font-heading">Participants (Emails comma separated)</label>
            <input
              type="text"
              value={participantsText}
              onChange={e => setParticipantsText(e.target.value)}
              placeholder="e.g. dev@fristinetech.com, manager@fristinetech.com"
              className="w-full bg-slate-100/50 dark:bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 font-heading">Agenda / Details</label>
            <textarea
              rows={2}
              value={agenda}
              onChange={e => setAgenda(e.target.value)}
              placeholder="Enter meeting agenda..."
              className="w-full bg-slate-100/50 dark:bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border/60 bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 px-4 py-2 text-muted-foreground transition-all font-semibold font-heading"
            >
              Cancel
            </button>
            <Button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-primary text-white hover:scale-105 transition-all px-4 py-2 font-semibold font-heading"
            >
              {loading ? 'Scheduling...' : 'Save Meeting'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
