import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Calendar, Clock, ExternalLink, Loader2, Play, Trash2, Users } from 'lucide-react'
import { useScheduledMeetingStore, type ScheduledMeeting } from '../store/scheduledMeetingStore'
import { useAuthStore } from '../store/authStore'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { ScrollArea } from './ui/scroll-area'

interface UpcomingScheduleProps {
  onJoinAndRecord?: (meeting: ScheduledMeeting) => void
}

const PLATFORM_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  'google-meet': { bg: 'rgba(34,197,94,0.12)', text: 'rgb(74,222,128)', border: 'rgba(34,197,94,0.25)' },
  'zoom': { bg: 'rgba(59,130,246,0.12)', text: 'rgb(96,165,250)', border: 'rgba(59,130,246,0.25)' },
  'zoho-meeting': { bg: 'rgba(245,158,11,0.12)', text: 'rgb(251,191,36)', border: 'rgba(245,158,11,0.25)' },
  'teams': { bg: 'rgba(139,92,246,0.12)', text: 'rgb(167,139,250)', border: 'rgba(139,92,246,0.25)' },
  'webex': { bg: 'rgba(6,182,212,0.12)', text: 'rgb(34,211,238)', border: 'rgba(6,182,212,0.25)' },
}

const PLATFORM_LABELS: Record<string, string> = {
  'google-meet': 'Google Meet',
  'zoom': 'Zoom',
  'zoho-meeting': 'Zoho Meeting',
  'teams': 'MS Teams',
  'webex': 'Webex',
}

function getCountdown(startTime: string): { label: string; urgency: 'past' | 'imminent' | 'soon' | 'later' } {
  const now = Date.now()
  const start = new Date(startTime).getTime()
  const diff = start - now

  if (diff <= 0) return { label: 'Started', urgency: 'past' }

  const mins = Math.floor(diff / 60000)
  const hrs = Math.floor(mins / 60)
  const remainMins = mins % 60

  if (mins <= 15) return { label: `${mins}m`, urgency: 'imminent' }
  if (mins <= 60) return { label: `${mins}m`, urgency: 'soon' }
  return { label: `${hrs}h ${remainMins}m`, urgency: 'later' }
}

function formatTime(isoStr: string): string {
  return new Date(isoStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function UpcomingSchedule({ onJoinAndRecord }: UpcomingScheduleProps) {
  const meetings = useScheduledMeetingStore(s => s.meetings)
  const removeMeeting = useScheduledMeetingStore(s => s.removeMeeting)
  const clearPast = useScheduledMeetingStore(s => s.clearPast)
  const syncToSupabase = useScheduledMeetingStore(s => s.syncToSupabase)
  const fetchFromSupabase = useScheduledMeetingStore(s => s.fetchFromSupabase)
  const user = useAuthStore(s => s.user)
  const [, setTick] = useState(0)
  const [syncing, setSyncing] = useState(false)

  // Tick every 30s to update countdowns
  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 30000)
    return () => clearInterval(interval)
  }, [])

  // On mount: clear past meetings and fetch from Supabase
  useEffect(() => {
    clearPast()
    if (user?.id) {
      fetchFromSupabase(user.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  const handleSync = async () => {
    if (!user?.id) return
    setSyncing(true)
    try {
      await syncToSupabase(user.id)
      await fetchFromSupabase(user.id)
    } finally {
      setSyncing(false)
    }
  }

  const todayMeetings = useMemo(() => {
    const now = new Date()
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const endOfDay = startOfDay + 86400000
    return meetings.filter(m => {
      const t = new Date(m.startTime).getTime()
      return t >= startOfDay && t < endOfDay
    })
  }, [meetings])

  if (todayMeetings.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-12 px-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border/40 bg-white/[0.03]">
          <Calendar className="h-7 w-7 text-muted-foreground/60" />
        </div>
        <div className="text-center">
          <h3 className="text-sm font-medium text-foreground/80">No meetings scheduled</h3>
          <p className="mt-1 text-xs text-muted-foreground leading-relaxed max-w-[260px]">
            Open Gmail or Zoho Mail with the FI MOM extension to automatically detect today's meetings.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border/30 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[linear-gradient(135deg,rgba(139,92,246,0.2),rgba(45,212,191,0.15))] border border-primary/20">
            <Calendar className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-foreground">Today's Schedule</h2>
            <p className="text-[11px] text-muted-foreground">
              {todayMeetings.length} meeting{todayMeetings.length !== 1 ? 's' : ''} today
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleSync}
          disabled={syncing || !user?.id}
          className="h-8 gap-1.5 text-xs"
        >
          {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span className="text-[11px]">Sync</span>}
        </Button>
      </div>

      {/* Meeting Cards */}
      <ScrollArea className="flex-1 px-4 py-3">
        <div className="flex flex-col gap-3">
          <AnimatePresence mode="popLayout">
            {todayMeetings.map((meeting, i) => (
              <ScheduleCard
                key={meeting.id}
                meeting={meeting}
                index={i}
                onJoin={() => onJoinAndRecord?.(meeting)}
                onRemove={() => removeMeeting(meeting.id)}
              />
            ))}
          </AnimatePresence>
        </div>
      </ScrollArea>
    </div>
  )
}

function ScheduleCard({
  meeting,
  index,
  onJoin,
  onRemove,
}: {
  meeting: ScheduledMeeting
  index: number
  onJoin: () => void
  onRemove: () => void
}) {
  const countdown = getCountdown(meeting.startTime)
  const colors = PLATFORM_COLORS[meeting.platform] || PLATFORM_COLORS['google-meet']
  const platformLabel = PLATFORM_LABELS[meeting.platform] || meeting.platform

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.95 }}
      transition={{ duration: 0.25, delay: index * 0.05, ease: [0.2, 0.8, 0.2, 1] }}
      className="group relative overflow-hidden rounded-2xl border border-border/40 bg-white/[0.02] transition-all duration-300 hover:border-border/60 hover:bg-white/[0.04] hover:shadow-[0_8px_32px_-12px_rgba(139,92,246,0.15)]"
    >
      {/* Urgency indicator stripe */}
      <div
        className="absolute inset-y-0 left-0 w-1 transition-all duration-300"
        style={{
          background:
            countdown.urgency === 'imminent'
              ? 'linear-gradient(180deg, #ef4444, #f97316)'
              : countdown.urgency === 'soon'
              ? 'linear-gradient(180deg, #f59e0b, #eab308)'
              : countdown.urgency === 'past'
              ? 'linear-gradient(180deg, rgba(148,163,184,0.3), rgba(148,163,184,0.1))'
              : 'linear-gradient(180deg, rgba(139,92,246,0.5), rgba(45,212,191,0.3))',
        }}
      />

      <div className="px-4 py-3.5 pl-5">
        {/* Top row: time + platform + countdown */}
        <div className="flex items-center gap-2 mb-2">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            <span className="font-medium">{formatTime(meeting.startTime)}</span>
          </div>
          <Badge
            variant="outline"
            className="h-5 rounded-md border px-1.5 text-[10px] font-medium"
            style={{
              backgroundColor: colors.bg,
              color: colors.text,
              borderColor: colors.border,
            }}
          >
            {platformLabel}
          </Badge>
          <div className="ml-auto">
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                countdown.urgency === 'imminent'
                  ? 'bg-red-500/15 text-red-400 animate-pulse'
                  : countdown.urgency === 'soon'
                  ? 'bg-amber-500/15 text-amber-400'
                  : countdown.urgency === 'past'
                  ? 'bg-slate-500/15 text-slate-400'
                  : 'bg-primary/10 text-primary'
              }`}
            >
              {countdown.urgency !== 'past' && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
              {countdown.label}
            </span>
          </div>
        </div>

        {/* Title */}
        <h3 className="text-sm font-semibold text-foreground leading-snug line-clamp-2 mb-1.5">
          {meeting.title}
        </h3>

        {/* Organizer */}
        {meeting.organizer && (
          <p className="text-[11px] text-muted-foreground mb-2 truncate">
            Organized by {meeting.organizer.replace(/<.*>/, '').trim()}
          </p>
        )}

        {/* Attendees row */}
        {meeting.attendees.length > 0 && (
          <div className="flex items-center gap-1.5 mb-3">
            <Users className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0" />
            <div className="flex flex-wrap gap-1 overflow-hidden max-h-5">
              {meeting.attendees.slice(0, 4).map((a, i) => (
                <span
                  key={i}
                  className="inline-flex items-center rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-muted-foreground border border-border/20"
                  title={a.email || a.name}
                >
                  {a.name.split(' ')[0]}
                </span>
              ))}
              {meeting.attendees.length > 4 && (
                <span className="inline-flex items-center rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-muted-foreground border border-border/20">
                  +{meeting.attendees.length - 4}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={onJoin}
            className="h-8 flex-1 gap-1.5 rounded-xl bg-[linear-gradient(135deg,rgba(139,92,246,0.9),rgba(59,130,246,0.9))] text-white text-xs font-medium hover:opacity-90 border-0 shadow-[0_4px_16px_-4px_rgba(139,92,246,0.4)]"
          >
            <Play className="h-3.5 w-3.5" />
            Join & Record
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => window.open(meeting.meetingLink, '_blank')}
            className="h-8 w-8 p-0 rounded-xl"
            title="Open meeting link"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onRemove}
            className="h-8 w-8 p-0 rounded-xl text-muted-foreground hover:text-destructive"
            title="Remove"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </motion.div>
  )
}
