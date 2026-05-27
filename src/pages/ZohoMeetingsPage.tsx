import { useState, useEffect, useCallback, useMemo } from 'react'
import { useSettingsStore } from '../store/settingsStore'
import {
  listUpcomingMeetings,
  getMeetingParticipants,
  parseZohoDate,
  createMeeting,
  updateMeeting,
  deleteMeeting,
  type ZohoSession,
  type ZohoParticipant,
} from '../utils/zohoMeetingClient'
import { PremiumSelect } from '../components/ui/premium-select'
import { open } from '@tauri-apps/plugin-shell'
import { toast } from 'sonner'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Calendar as CalendarIcon,
  Clock,
  ExternalLink,
  RefreshCw,
  Users,
  Video,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Globe,
  Link2,
  UserCircle,
  Plus,
  Edit2,
  Trash2,
  X,
  Search,
} from 'lucide-react'

// ─── timezone choices ────────────────────────────────────────────────────────

const COMMON_TIMEZONES = [
  { value: 'Asia/Kolkata', label: 'India (IST - GMT+5:30)' },
  { value: 'America/New_York', label: 'Eastern Time (EST/EDT - GMT-5/-4)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PST/PDT - GMT-8/-7)' },
  { value: 'Europe/London', label: 'London (GMT/BST - GMT+0/+1)' },
  { value: 'Europe/Paris', label: 'Central Europe (CET/CEST - GMT+1/+2)' },
  { value: 'Asia/Singapore', label: 'Singapore (SGT - GMT+8)' },
  { value: 'UTC', label: 'Universal Coordinated Time (UTC)' },
]

// ─── helper functions ────────────────────────────────────────────────────────

function formatDateTime(startTime: string): { date: string; time: string } {
  try {
    const d = parseZohoDate(startTime)
    return {
      date: d.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
      time: d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
    }
  } catch {
    return { date: '—', time: '—' }
  }
}

function formatDuration(hours: number): string {
  if (!hours || isNaN(hours)) return '—'
  const h = Math.floor(hours)
  const m = Math.round((hours - h) * 60)
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

function isUpcoming(startTime: string): boolean {
  try {
    return parseZohoDate(startTime).getTime() > Date.now()
  } catch {
    return false
  }
}

// ─── participant panel ────────────────────────────────────────────────────────

interface ParticipantPanelProps {
  zsoid: string
  meetingKey: string
}

function ParticipantPanel({ zsoid, meetingKey }: ParticipantPanelProps) {
  const [participants, setParticipants] = useState<ZohoParticipant[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    getMeetingParticipants(zsoid, meetingKey)
      .then((data) => { if (!cancelled) { setParticipants(data); setLoading(false) } })
      .catch((e) => { if (!cancelled) { setError(e.message || 'Failed to load participants'); setLoading(false) } })
    return () => { cancelled = true }
  }, [zsoid, meetingKey])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-6 gap-2 text-xs text-indigo-600 dark:text-indigo-400">
        <Loader2 size={14} className="animate-spin" />
        <span>Loading participant roster…</span>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center gap-2 text-xs text-rose-600 bg-rose-500/5 border border-rose-500/20 rounded-xl p-3 dark:text-rose-400 dark:bg-rose-500/10">
        <AlertCircle size={13} />
        <span>{error}</span>
      </div>
    )
  }

  if (participants.length === 0) {
    return <div className="text-xs text-slate-500 py-4 text-center">No participants registered for this session.</div>
  }

  return (
    <motion.ul 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-2 mt-2 max-h-48 overflow-y-auto pr-1"
    >
      {participants.map((p, i) => (
        <li key={i} className="flex items-center justify-between gap-3 bg-slate-100/50 border border-slate-200/50 rounded-xl px-3 py-2.5 hover:border-slate-300 dark:bg-slate-900/50 dark:border-slate-800/40 dark:hover:border-slate-800 transition-colors">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserCircle size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">{p.name}</span>
              {p.email && <span className="text-[10px] text-slate-500 truncate">{p.email}</span>}
            </div>
          </div>
          <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
            p.role.toLowerCase() === 'host' || p.role.toLowerCase() === 'presenter'
              ? 'bg-indigo-500/10 text-indigo-600 border border-indigo-500/25 dark:text-indigo-300 dark:border-indigo-500/20'
              : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
          }`}>
            {p.role}
          </span>
        </li>
      ))}
    </motion.ul>
  )
}

// ─── meeting card ────────────────────────────────────────────────────────────

interface MeetingCardProps {
  session: ZohoSession
  zsoid: string
  onEdit: (s: ZohoSession) => void
  onDelete: (meetingKey: string, topic: string) => void
}

function MeetingCard({ session, zsoid, onEdit, onDelete }: MeetingCardProps) {
  const [expanded, setExpanded] = useState(false)
  const { date, time } = formatDateTime(session.startTime)
  const upcoming = isUpcoming(session.startTime)

  async function handleJoin() {
    if (!session.joinLink) return
    try { await open(session.joinLink) } catch { /* ignore */ }
  }

  return (
    <motion.article 
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className={`group relative rounded-2xl p-4 border transition-all duration-300 ${
        upcoming 
          ? 'bg-gradient-to-br from-indigo-500/2 to-purple-500/2 border-indigo-500/15 shadow-[0_4px_24px_rgba(99,102,241,0.02)] hover:border-indigo-500/35 dark:from-indigo-500/5 dark:to-purple-500/5 dark:border-indigo-500/15 dark:shadow-[0_4px_24px_rgba(99,102,241,0.04)] dark:hover:border-indigo-500/30' 
          : 'bg-slate-50/50 border-slate-200 hover:border-slate-300 dark:bg-slate-900/30 dark:border-slate-800/80 dark:hover:border-slate-700/80'
      }`}
    >
      {/* status tag */}
      <div className={`absolute top-4 right-4 text-[10px] font-bold px-2.5 py-0.5 rounded-full tracking-wide ${
        upcoming 
          ? 'bg-indigo-50 text-indigo-600 border border-indigo-200 dark:bg-indigo-500/12 dark:text-indigo-300 dark:border-indigo-500/20' 
          : 'bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700/30'
      }`}>
        {upcoming ? 'Upcoming' : 'Past'}
      </div>

      {/* header */}
      <div className="flex items-start gap-3">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
          upcoming 
            ? 'bg-indigo-500/8 text-indigo-600 border border-indigo-500/15 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/15' 
            : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
        }`}>
          <Video size={16} />
        </div>
        <div className="flex flex-col pr-24 min-w-0">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors duration-200">
            {session.topic || 'Untitled Meeting'}
          </h3>
          <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 uppercase tracking-tight mt-0.5">
            Key: {session.meetingKey}
          </span>
        </div>
      </div>

      {/* meta info */}
      <div className="flex flex-wrap gap-x-4 gap-y-2 mt-4 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-200 dark:border-slate-900/60 pt-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <CalendarIcon size={12} className="text-slate-400 dark:text-slate-500" />
          <span className="truncate">{date}</span>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          <Clock size={12} className="text-slate-400 dark:text-slate-500" />
          <span>{time}</span>
        </div>
        {session.duration > 0 && (
          <div className="flex items-center gap-1.5">
            <Clock size={12} className="text-slate-400 dark:text-slate-500" />
            <span>{formatDuration(session.duration)}</span>
          </div>
        )}
        {session.timezone && (
          <div className="flex items-center gap-1.5 min-w-0 max-w-[150px]">
            <Globe size={12} className="text-slate-400 dark:text-slate-500" />
            <span className="truncate" title={session.timezone}>{session.timezone}</span>
          </div>
        )}
        {session.presenterEmail && (
          <div className="flex items-center gap-1.5 min-w-0" title={session.presenterEmail}>
            <UserCircle size={12} className="text-slate-400 dark:text-slate-500" />
            <span className="truncate text-slate-400 dark:text-slate-500">{session.presenterEmail}</span>
          </div>
        )}
      </div>

      {/* link preview */}
      {session.joinLink && (
        <div className="flex items-center gap-1.5 text-[10px] text-indigo-600 bg-indigo-50 rounded-lg px-2 py-1 mt-3 border border-indigo-100 max-w-max dark:text-indigo-400/80 dark:bg-indigo-500/5 dark:border-indigo-500/10">
          <Link2 size={11} className="shrink-0" />
          <span className="truncate max-w-[280px] font-mono">{session.joinLink}</span>
        </div>
      )}

      {/* action footer */}
      <div className="flex items-center justify-between gap-4 mt-4 pt-3 border-t border-slate-200 dark:border-slate-900/40">
        <div className="flex items-center gap-2">
          {session.joinLink && (
            <button 
              onClick={handleJoin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-all shadow-[0_2px_10px_rgba(99,102,241,0.15)] hover:shadow-[0_4px_14px_rgba(99,102,241,0.25)] hover:-translate-y-0.5 active:translate-y-0"
            >
              <ExternalLink size={12} />
              Join Session
            </button>
          )}
          <button 
            onClick={() => setExpanded(!expanded)}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700/30"
          >
            <Users size={12} />
            Participants
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>

        {/* edit/delete icons */}
        <div className="flex items-center gap-1">
          <button 
            onClick={() => onEdit(session)}
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-100 hover:bg-indigo-50 border border-slate-200 text-slate-500 hover:text-indigo-600 dark:bg-slate-800/40 dark:hover:bg-indigo-500/10 dark:border-slate-800 dark:text-slate-400 dark:hover:text-indigo-400 transition-colors"
            title="Edit Details"
          >
            <Edit2 size={12} />
          </button>
          <button 
            onClick={() => onDelete(session.meetingKey, session.topic)}
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-slate-100 hover:bg-rose-50 border border-slate-200 text-slate-500 hover:text-rose-600 dark:bg-slate-800/40 dark:hover:bg-rose-500/10 dark:border-slate-800 dark:text-slate-400 dark:hover:text-rose-400 transition-colors"
            title="Delete Session"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {/* expanded participants drawer */}
      {expanded && (
        <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-900/60">
          <ParticipantPanel zsoid={zsoid} meetingKey={session.meetingKey} />
        </div>
      )}
    </motion.article>
  )
}

// ─── main page ───────────────────────────────────────────────────────────────

export default function ZohoMeetingsPage() {
  const { zohoZsoid, zohoRefreshToken } = useSettingsStore()
  const [sessions, setSessions] = useState<ZohoSession[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastFetched, setLastFetched] = useState<Date | null>(null)

  // search, filter, summary stats
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTab, setActiveTab] = useState<'all' | 'upcoming' | 'past'>('all')

  // modal & CRUD states
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create')
  const [modalLoading, setModalLoading] = useState(false)
  const [loadingEditParticipants, setLoadingEditParticipants] = useState(false)
  
  // form fields
  const [selectedMeetingKey, setSelectedMeetingKey] = useState<string | null>(null)
  const [formTopic, setFormTopic] = useState('')
  const [formStartDate, setFormStartDate] = useState('')
  const [formStartTime, setFormStartTime] = useState('')
  const [formDuration, setFormDuration] = useState('60')
  const [formTimezone, setFormTimezone] = useState('Asia/Kolkata')
  const [formParticipants, setFormParticipants] = useState<string[]>([])
  const [newEmailInput, setNewEmailInput] = useState('')

  const isConfigured = Boolean(zohoZsoid && zohoRefreshToken)

  const fetchMeetings = useCallback(async () => {
    if (!zohoZsoid) return
    setLoading(true)
    setError(null)
    try {
      const data = await listUpcomingMeetings(zohoZsoid)
      setSessions(data)
      setLastFetched(new Date())
    } catch (e: any) {
      setError(e.message || 'Failed to fetch meetings')
    } finally {
      setLoading(false)
    }
  }, [zohoZsoid])

  useEffect(() => {
    if (isConfigured) fetchMeetings()
  }, [isConfigured, fetchMeetings])

  // Open Create Modal
  function handleOpenCreate() {
    setModalMode('create')
    setSelectedMeetingKey(null)
    setFormTopic('')
    
    // Default to nearest hour
    const now = new Date()
    now.setMinutes(0, 0, 0)
    now.setHours(now.getHours() + 1)
    
    // Format YYYY-MM-DD
    const yyyy = now.getFullYear()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    const dd = String(now.getDate()).padStart(2, '0')
    setFormStartDate(`${yyyy}-${mm}-${dd}`)
    
    // Format HH:MM
    const hh = String(now.getHours()).padStart(2, '0')
    const min = String(now.getMinutes()).padStart(2, '0')
    setFormStartTime(`${hh}:${min}`)
    
    setFormDuration('60')
    setFormTimezone('Asia/Kolkata')
    setFormParticipants([])
    setNewEmailInput('')
    setIsModalOpen(true)
  }

  // Open Edit Modal
  async function handleOpenEdit(session: ZohoSession) {
    setModalMode('edit')
    setSelectedMeetingKey(session.meetingKey)
    setFormTopic(session.topic)
    setFormParticipants([])
    setNewEmailInput('')
    setFormDuration(String(Math.round((session.duration || 1) * 60)))
    setFormTimezone(session.timezone || 'Asia/Kolkata')
    
    try {
      const d = parseZohoDate(session.startTime)
      const yyyy = d.getFullYear()
      const mm = String(d.getMonth() + 1).padStart(2, '0')
      const dd = String(d.getDate()).padStart(2, '0')
      setFormStartDate(`${yyyy}-${mm}-${dd}`)
      
      const hh = String(d.getHours()).padStart(2, '0')
      const min = String(d.getMinutes()).padStart(2, '0')
      setFormStartTime(`${hh}:${min}`)
    } catch {
      const now = new Date()
      setFormStartDate(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`)
      setFormStartTime(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`)
    }

    setIsModalOpen(true)
    setLoadingEditParticipants(true)

    if (zohoZsoid) {
      try {
        const parts = await getMeetingParticipants(zohoZsoid, session.meetingKey)
        const emails = parts.map(p => p.email).filter(Boolean)
        setFormParticipants(emails)
      } catch (err) {
        console.warn('Failed to load participants for edit:', err)
      } finally {
        setLoadingEditParticipants(false)
      }
    }
  }

  // Handle Create or Update Submit
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!zohoZsoid) return
    if (!formTopic.trim()) {
      toast.error('Please enter a meeting topic')
      return
    }

    setModalLoading(true)
    try {
      const startDate = new Date(`${formStartDate}T${formStartTime}`)
      if (isNaN(startDate.getTime())) {
        throw new Error('Invalid start date or time combination')
      }

      if (modalMode === 'create') {
        await createMeeting(zohoZsoid, {
          topic: formTopic,
          startTime: startDate,
          duration: Number(formDuration),
          timezone: formTimezone,
          participants: formParticipants,
        })
        toast.success('Zoho Meeting created successfully!')
      } else {
        if (!selectedMeetingKey) return
        await updateMeeting(zohoZsoid, selectedMeetingKey, {
          topic: formTopic,
          startTime: startDate,
          duration: Number(formDuration),
          timezone: formTimezone,
          participants: formParticipants,
        })
        toast.success('Zoho Meeting updated successfully!')
      }
      setIsModalOpen(false)
      fetchMeetings()
    } catch (err: any) {
      toast.error(err.message || 'Operation failed')
    } finally {
      setModalLoading(false)
    }
  }

  // Handle Delete
  async function handleDelete(meetingKey: string, topic: string) {
    if (!zohoZsoid) return
    const confirmed = window.confirm(`Are you sure you want to delete the meeting "${topic}"?`)
    if (!confirmed) return

    const tid = toast.loading('Deleting Zoho Meeting…')
    try {
      await deleteMeeting(zohoZsoid, meetingKey)
      toast.success('Meeting deleted successfully', { id: tid })
      fetchMeetings()
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete meeting', { id: tid })
    }
  }

  // Add Participant Email Chip
  function handleAddParticipant() {
    const email = newEmailInput.trim().toLowerCase()
    if (!email) return
    if (!email.includes('@') || !email.includes('.')) {
      toast.error('Please enter a valid email address')
      return
    }
    if (formParticipants.includes(email)) {
      toast.error('Participant email already added')
      return
    }
    setFormParticipants([...formParticipants, email])
    setNewEmailInput('')
  }

  // Remove Participant Email Chip
  function handleRemoveParticipant(emailToRemove: string) {
    setFormParticipants(formParticipants.filter(email => email !== emailToRemove))
  }

  // Summary Counters
  const summaryStats = useMemo(() => {
    const total = sessions.length
    const upcoming = sessions.filter(s => isUpcoming(s.startTime)).length
    const past = total - upcoming
    return { total, upcoming, past }
  }, [sessions])

  // Filter & Search logic
  const filteredSessions = useMemo(() => {
    return sessions.filter(s => {
      const matchesSearch = s.topic.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            s.presenterEmail.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            s.meetingKey.toLowerCase().includes(searchQuery.toLowerCase())
      
      const upcoming = isUpcoming(s.startTime)
      if (activeTab === 'upcoming') return matchesSearch && upcoming
      if (activeTab === 'past') return matchesSearch && !upcoming
      return matchesSearch
    })
  }, [sessions, searchQuery, activeTab])

  // ── not configured ──
  if (!isConfigured) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-transparent">
        <div className="max-w-md w-full bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800/80 rounded-3xl p-8 text-center backdrop-blur-xl shadow-2xl animate-fade-slide-up">
          <div className="w-16 h-16 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20 text-indigo-600 dark:text-indigo-400 rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-inner">
            <Video size={28} />
          </div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 tracking-tight">Zoho Meeting not connected</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 leading-relaxed max-w-sm mx-auto">
            Link your Zoho Developer credentials to import schedules and participant matrices. Configure now in Settings.
          </p>
        </div>
      </div>
    )
  }

  // ── main dashboard ──
  return (
    <div className="flex-1 flex flex-col gap-6 p-6 overflow-y-auto bg-transparent relative select-none">
      {/* background glass highlight */}
      <div className="absolute top-0 right-1/4 w-80 h-80 bg-indigo-500/5 rounded-full blur-[120px] pointer-events-none animate-pulse duration-[6000ms]" />

      {/* header */}
      <header className="flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <Video size={20} className="text-primary animate-pulse" />
            <h1 className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-foreground via-primary to-purple-600 bg-clip-text text-transparent">
              Zoho Sessions
            </h1>
            {lastFetched && (
              <span className="text-[10px] font-mono text-muted-foreground bg-muted border border-border rounded-full px-2.5 py-0.5 ml-1 shrink-0 shadow-inner">
                Synced {lastFetched.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 font-medium">Manage live remote conferences, sync rosters, and generate action items.</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchMeetings}
            disabled={loading}
            className="h-9 px-3.5 inline-flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 dark:bg-slate-900/50 dark:hover:bg-slate-800 dark:text-slate-300 dark:border-slate-800 rounded-xl text-xs font-semibold transition-all duration-200 active:scale-95 disabled:opacity-50"
            title="Reload from Zoho"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-primary' : 'transition-transform group-hover:rotate-180'} />
            {loading ? 'Refreshing…' : 'Sync'}
          </button>
          <button
            onClick={handleOpenCreate}
            className="h-9 px-4 inline-flex items-center justify-center gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs font-bold transition-all duration-200 shadow-soft hover:-translate-y-0.5 active:translate-y-0 active:scale-95"
          >
            <Plus size={14} />
            Schedule
          </button>
        </div>
      </header>

      {/* compact summary stats row with absolute theme contrast */}
      <section className="grid grid-cols-3 gap-3 shrink-0">
        {[
          { label: 'Total Scheduled', val: summaryStats.total, color: 'text-primary', bg: 'bg-primary/5 border-primary/10' },
          { label: 'Upcoming Meetings', val: summaryStats.upcoming, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-500/2 border-emerald-500/10 dark:bg-emerald-500/5 dark:border-emerald-500/10' },
          { label: 'Past Meetings', val: summaryStats.past, color: 'text-slate-600 dark:text-slate-400', bg: 'bg-slate-500/2 border-slate-500/10 dark:bg-slate-500/5 dark:border-slate-500/10' },
        ].map((stat, i) => (
          <div key={i} className={`border rounded-2xl p-3.5 flex flex-col gap-1 backdrop-blur-md transition-all hover:scale-[1.01] ${stat.bg}`}>
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-500 uppercase tracking-wider">{stat.label}</span>
            <span className={`text-xl font-extrabold tracking-tight ${stat.color}`}>{stat.val}</span>
          </div>
        ))}
      </section>

      {/* filter tab row & search control */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0 bg-slate-100/50 border border-slate-200 dark:bg-slate-950/20 dark:border-slate-900/80 rounded-2xl p-2.5 backdrop-blur-md">
        {/* tabs */}
        <div className="flex bg-slate-200/60 p-0.5 rounded-xl border border-slate-300/60 dark:bg-slate-950/60 dark:border-slate-900/60 relative">
          {(['all', 'upcoming', 'past'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`relative px-4 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors z-10 ${
                activeTab === tab ? 'text-indigo-600 dark:text-indigo-200' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              {activeTab === tab && (
                <motion.div 
                  layoutId="activeFilterTabBg"
                  className="absolute inset-0 bg-indigo-500/8 border border-indigo-500/15 dark:bg-indigo-500/10 dark:border-indigo-500/20 rounded-lg -z-10"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
              {tab}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-64 max-w-full">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-xl text-slate-800 outline-none placeholder:text-slate-400 focus:border-indigo-500/40 transition-colors focus:bg-slate-50 dark:bg-slate-950/50 dark:border-slate-900 dark:text-slate-200"
            placeholder="Search topic, presenter, key…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* error banner */}
      {error && (
        <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-rose-500/5 border border-rose-500/20 text-rose-600 dark:text-rose-300 text-xs shrink-0 leading-normal">
          <AlertCircle size={15} className="text-rose-600 dark:text-rose-400 shrink-0" />
          <span className="flex-1 font-medium">{error}</span>
          <button onClick={fetchMeetings} className="px-2.5 py-1 text-[10px] font-bold border border-rose-500/30 hover:bg-rose-500/10 rounded-lg text-rose-600 dark:text-rose-300 shrink-0 transition-colors">
            Retry
          </button>
        </div>
      )}

      {/* list container */}
      <div className="flex-1 min-h-0 flex flex-col">
        {/* skeleton loading state */}
        {loading && sessions.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="premium-glass h-28 rounded-2xl p-4 flex flex-col justify-between border border-border/40 select-none overflow-hidden relative">
                <div className="shimmer absolute inset-0 opacity-[0.08] dark:opacity-[0.04]" />
                <div className="flex justify-between items-start gap-4 z-10">
                  <div className="space-y-2.5 flex-1 min-w-0">
                    <div className="shimmer h-4 rounded w-3/4 opacity-60" />
                    <div className="shimmer h-3.5 rounded w-1/2 opacity-40" />
                  </div>
                  <div className="shimmer h-6 rounded-lg w-16 opacity-30 shrink-0" />
                </div>
                <div className="flex gap-3 mt-4 z-10">
                  <div className="shimmer h-5 rounded-md w-24 opacity-30" />
                  <div className="shimmer h-5 rounded-md w-20 opacity-30" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredSessions.length === 0 ? (
          /* empty state */
          <div className="my-auto py-12 flex flex-col items-center justify-center text-center bg-slate-50/30 dark:bg-slate-950/10 border border-slate-200 dark:border-slate-900/40 rounded-3xl p-6">
            <div className="w-12 h-12 bg-slate-100 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 rounded-2xl flex items-center justify-center mb-4">
              <CalendarIcon size={20} />
            </div>
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-400">No sessions match query</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-[240px]">Modify filter selections or click Schedule to book a new appointment.</p>
          </div>
        ) : (
          /* card list grid */
          <motion.div 
            layout
            className="space-y-3 pb-4"
          >
            <AnimatePresence mode="popLayout">
              {filteredSessions.map((s) => (
                <MeetingCard
                  key={s.meetingKey}
                  session={s}
                  zsoid={zohoZsoid!}
                  onEdit={handleOpenEdit}
                  onDelete={handleDelete}
                />
              ))}
            </AnimatePresence>
          </motion.div>
        )}
      </div>

      {/* OVERLAY POPUP DIALOG MODAL */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 flex items-center justify-center z-50 p-4 select-none">
            {/* backdrop blur */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => { if (!modalLoading) setIsModalOpen(false) }}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-md"
            />

            {/* modal card container */}
            <motion.div 
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="w-full max-w-lg bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden relative z-10 flex flex-col max-h-[90vh] dark:bg-slate-900 dark:border-slate-800/80"
            >
              {/* modal header */}
              <header className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-b-slate-950/60 shrink-0">
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider flex items-center gap-2">
                  <Video size={14} className="text-indigo-600 dark:text-indigo-400" />
                  {modalMode === 'create' ? 'Schedule Session' : 'Edit Session'}
                </h3>
                <button 
                  onClick={() => setIsModalOpen(false)}
                  disabled={modalLoading}
                  className="w-7 h-7 rounded-lg flex items-center justify-center bg-slate-100 hover:bg-slate-200 border border-slate-200 dark:bg-slate-950/20 dark:hover:bg-slate-950/60 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                >
                  <X size={14} />
                </button>
              </header>

              {/* modal scrollable form body */}
              <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
                {/* topic */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Topic / Title</label>
                  <input
                    type="text"
                    required
                    disabled={modalLoading}
                    value={formTopic}
                    onChange={(e) => setFormTopic(e.target.value)}
                    placeholder="e.g. Q4 Deliverables Walkthrough"
                    className="w-full h-10 px-3.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:border-indigo-500/40 outline-none transition-colors dark:bg-slate-950/60 dark:border-slate-950 dark:text-slate-200"
                  />
                </div>

                {/* split date time picker */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Schedule Time</label>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="relative">
                      <CalendarIcon size={12} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo-600 dark:text-indigo-400 pointer-events-none" />
                      <input
                        type="date"
                        required
                        disabled={modalLoading}
                        value={formStartDate}
                        onChange={(e) => setFormStartDate(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 outline-none focus:border-indigo-500/40 transition-colors dark:bg-slate-950/60 dark:border-slate-950 dark:text-slate-200"
                      />
                    </div>
                    <div className="relative">
                      <Clock size={12} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo-600 dark:text-indigo-400 pointer-events-none" />
                      <input
                        type="time"
                        required
                        disabled={modalLoading}
                        value={formStartTime}
                        onChange={(e) => setFormStartTime(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 outline-none focus:border-indigo-500/40 transition-colors dark:bg-slate-950/60 dark:border-slate-950 dark:text-slate-200"
                      />
                    </div>
                  </div>
                </div>

                {/* Duration & Timezone */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Duration</label>
                    <PremiumSelect
                      value={formDuration}
                      onChange={(e) => setFormDuration(e.target.value)}
                      disabled={modalLoading}
                    >
                      <option value="15">15 Minutes</option>
                      <option value="30">30 Minutes</option>
                      <option value="45">45 Minutes</option>
                      <option value="60">1 Hour</option>
                      <option value="90">1.5 Hours</option>
                      <option value="120">2 Hours</option>
                      <option value="180">3 Hours</option>
                    </PremiumSelect>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Timezone</label>
                    <PremiumSelect
                      value={formTimezone}
                      onChange={(e) => setFormTimezone(e.target.value)}
                      disabled={modalLoading}
                    >
                      {COMMON_TIMEZONES.map((tz) => (
                        <option key={tz.value} value={tz.value}>{tz.label}</option>
                      ))}
                    </PremiumSelect>
                  </div>
                </div>

                {/* participant tagging system */}
                <div className="flex flex-col gap-1.5 border-t border-slate-200 dark:border-slate-950/40 pt-4">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                    <span>Invite Rosters</span>
                    {loadingEditParticipants && (
                      <span className="inline-flex items-center gap-1 text-[9px] text-indigo-600 dark:text-indigo-400 lowercase">
                        <Loader2 size={8} className="animate-spin" /> Querying roster…
                      </span>
                    )}
                  </label>

                  <div className="flex gap-2">
                    <input
                      type="email"
                      disabled={modalLoading}
                      value={newEmailInput}
                      onChange={(e) => setNewEmailInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleAddParticipant()
                        }
                      }}
                      placeholder="invitee@company.com"
                      className="flex-1 h-9 px-3 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:border-indigo-500/40 outline-none transition-colors dark:bg-slate-950/60 dark:border-slate-955 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={handleAddParticipant}
                      disabled={modalLoading || !newEmailInput.trim()}
                      className="px-4 h-9 inline-flex items-center justify-center bg-slate-100 hover:bg-slate-200 border border-slate-200 text-indigo-600 dark:bg-slate-950/60 dark:hover:bg-slate-950/90 dark:border-slate-950 dark:text-indigo-400 text-xs font-semibold rounded-xl transition-colors shrink-0"
                    >
                      Add
                    </button>
                  </div>

                  {/* interactive chips list container */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 min-h-[52px] max-h-24 overflow-y-auto flex flex-wrap gap-1.5 content-start dark:bg-slate-950/30 dark:border-slate-950/50">
                    {formParticipants.length === 0 ? (
                      <span className="text-[10px] text-slate-400 dark:text-slate-600 m-auto">No participant emails added yet.</span>
                    ) : (
                      <AnimatePresence>
                        {formParticipants.map((email) => (
                          <motion.div 
                            key={email}
                            initial={{ scale: 0.8, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.8, opacity: 0 }}
                            className="inline-flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 text-indigo-700 px-2 py-0.5 rounded-full text-[10px] max-w-full overflow-hidden shrink-0 dark:bg-indigo-500/10 dark:border-indigo-500/25 dark:text-indigo-300"
                          >
                            <span className="truncate max-w-[200px]" title={email}>{email}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveParticipant(email)}
                              disabled={modalLoading}
                              className="w-3.5 h-3.5 rounded-full flex items-center justify-center text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-400 transition-colors"
                            >
                              <X size={8} />
                            </button>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    )}
                  </div>
                </div>

                {/* footer */}
                <footer className="flex justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-950/60 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    disabled={modalLoading}
                    className="h-9 px-4 inline-flex items-center justify-center bg-slate-100 hover:bg-slate-200 border border-slate-200 dark:bg-slate-950/30 dark:hover:bg-slate-800 dark:border-slate-950 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={modalLoading}
                    className="h-9 px-4 inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold rounded-xl transition-all duration-200 shadow-[0_2px_12px_rgba(99,102,241,0.15)] hover:shadow-[0_4px_18px_rgba(99,102,241,0.25)] disabled:opacity-50"
                  >
                    {modalLoading && <Loader2 size={13} className="animate-spin text-indigo-300" />}
                    {modalLoading ? 'Saving…' : modalMode === 'create' ? 'Schedule' : 'Save Changes'}
                  </button>
                </footer>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
