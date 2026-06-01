import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import { GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai'
import { ArrowLeft, Bot, Calendar, CalendarClock, ChevronDown, ChevronLeft, ChevronRight, Cloud, CloudOff, ExternalLink, GitBranch, Loader2, Mic, MicOff, Pencil, Plus, Search, Send, Sparkles, Trash2, Volume2, X, Video, Clock, Timer, Users, ArrowUpDown, Sun, Moon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { PremiumSelect } from '@/components/ui/premium-select'
import { useMeetingStore, type MeetingRecord } from '../store/meetingStore'
import { useMOMArchiveStore, type GeneratedMOMRecord } from '../store/momArchiveStore'
import { useSettingsStore } from '../store/settingsStore'
import { formatMeetingRecord } from '../utils/meetingFiles'
import { streamLLM, isLLMConfigured } from '../utils/llmClient'
import { retrieveRelevantSegments, formatSegmentsForAi, streamThreadAiAnswer } from '../utils/meetingAi'
import { useThreadStore } from '../store/threadStore'
import { MindmapCanvas } from '../components/MindmapCanvas'
import { useScheduledMeetingStore, type ScheduledMeeting } from '../store/scheduledMeetingStore'
import { createMeeting as createZohoMeeting } from '../utils/zohoMeetingClient'
import { triggerSync } from '../utils/syncEngine'

interface MeetingsPageProps {
  onStartNewMeeting?: () => void
  selectedMeetingId?: string | null
  onSelectMeeting?: (id: string | null) => void
}

export default function MeetingsPage({ onStartNewMeeting, selectedMeetingId, onSelectMeeting }: MeetingsPageProps) {
  const meetings = useMeetingStore(s => s.meetings)

  // Scheduled Meetings Store Hooks
  const scheduledMeetings = useScheduledMeetingStore(s => s.meetings)
  const addScheduledMeeting = useScheduledMeetingStore(s => s.addMeeting)
  const removeScheduledMeeting = useScheduledMeetingStore(s => s.removeMeeting)
  const updateScheduledMeeting = useScheduledMeetingStore(s => s.updateMeeting)
  const settings = useSettingsStore()

  useEffect(() => {
    triggerSync().catch(err => console.error('Failed to trigger sync on Meetings mount:', err))
  }, [])

  // Selection states (controlled by prop or local state)
  const [localSelectedId, setLocalSelectedId] = useState<string | null>(null)
  const selectedId = selectedMeetingId !== undefined ? selectedMeetingId : localSelectedId
  const setSelectedId = onSelectMeeting !== undefined ? onSelectMeeting : setLocalSelectedId

  const selectedMeeting = useMemo(
    () => meetings.find(meeting => meeting.id === selectedId) ?? null,
    [meetings, selectedId]
  )

  // Planner views and state
  const [activeTab, setActiveTab] = useState<'upcoming' | 'threads'>('upcoming')
  const [viewMode, setViewMode] = useState<'calendar' | 'table'>('calendar')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create')
  const [editingMeeting, setEditingMeeting] = useState<ScheduledMeeting | null>(null)

  // Sort states for Table View
  const [sortField, setSortField] = useState<'name' | 'date'>('date')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')

  // Pagination states for Table View
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 15

  // Month & Day selection states for Calendar View
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<Date | null>(new Date())

  // Dynamic Meeting Status
  const getMeetingStatus = (m: ScheduledMeeting): 'Upcoming' | 'In Progress' | 'Completed' | 'Cancelled' => {
    if (m.description?.toLowerCase().includes('cancelled') || (m as any).status === 'Cancelled') {
      return 'Cancelled'
    }
    const start = new Date(m.startTime).getTime()
    const duration = m.durationMinutes || 30
    const end = start + duration * 60 * 1000
    const now = Date.now()

    if (now < start) return 'Upcoming'
    if (now >= start && now <= end) return 'In Progress'
    return 'Completed'
  }

  // Filter scheduled meetings based on Tab and Date limits
  const filteredMeetings = useMemo(() => {
    const list = [...scheduledMeetings]
    if (activeTab === 'upcoming') {
      const now = Date.now()
      return list.filter(m => {
        const start = new Date(m.startTime).getTime()
        const duration = m.durationMinutes || 30
        const end = start + duration * 60 * 1000
        return end >= now && getMeetingStatus(m) !== 'Cancelled'
      })
    }
    return list
  }, [scheduledMeetings, activeTab])

  // Sorted and Paginated Meetings
  const sortedMeetings = useMemo(() => {
    return [...filteredMeetings].sort((a, b) => {
      if (sortField === 'date') {
        const tA = new Date(a.startTime).getTime()
        const tB = new Date(b.startTime).getTime()
        return sortOrder === 'asc' ? tA - tB : tB - tA
      } else {
        const nameA = a.title.toLowerCase()
        const nameB = b.title.toLowerCase()
        return sortOrder === 'asc' ? nameA.localeCompare(nameB) : nameB.localeCompare(nameA)
      }
    })
  }, [filteredMeetings, sortField, sortOrder])

  const totalPages = Math.ceil(sortedMeetings.length / itemsPerPage)
  const paginatedMeetings = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage
    return sortedMeetings.slice(start, start + itemsPerPage)
  }, [sortedMeetings, currentPage])

  // KPIs
  const kpis = useMemo(() => {
    const now = Date.now()
    const todayStr = new Date().toDateString()
    
    const upcomingToday = scheduledMeetings.filter(m => {
      const isToday = new Date(m.startTime).toDateString() === todayStr
      const start = new Date(m.startTime).getTime()
      return isToday && start >= now && getMeetingStatus(m) !== 'Cancelled'
    }).length

    const thisWeek = scheduledMeetings.filter(m => {
      const start = new Date(m.startTime).getTime()
      const diffDays = (start - now) / (1000 * 60 * 60 * 24)
      return diffDays >= 0 && diffDays <= 7 && getMeetingStatus(m) !== 'Cancelled'
    }).length

    const zohoConnected = !!settings.zohoZsoid

    return {
      upcomingToday,
      thisWeek,
      totalScheduled: scheduledMeetings.length,
      zohoConnected
    }
  }, [scheduledMeetings, settings.zohoZsoid])

  // Handle Sort Toggle
  const toggleSort = (field: 'name' | 'date') => {
    if (sortField === field) {
      setSortOrder(o => o === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortOrder('asc')
    }
    setCurrentPage(1)
  }

  // Handle Join meeting link
  const handleOpenJoinLink = async (url: string) => {
    if (!url) return
    try {
      const { open: openUrl } = await import('@tauri-apps/plugin-shell')
      await openUrl(url)
    } catch (err) {
      console.warn('Tauri open shell failed, falling back to browser window open:', err)
      window.open(url, '_blank')
    }
  }

  // Click row to view details (matching completed recordings in meetingStore)
  const handleViewMeetingDetail = (m: ScheduledMeeting) => {
    const matchedRecord = meetings.find(rec => 
      (rec.zohoMeetingJoinLink && rec.zohoMeetingJoinLink === m.meetingLink) ||
      rec.title.toLowerCase() === m.title.toLowerCase()
    )
    if (matchedRecord) {
      setSelectedId(matchedRecord.id)
    } else {
      toast.info('No completed audio recording or transcript found for this scheduled meeting.')
    }
  }

  // Monthly Calendar Calculations
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    const firstDay = new Date(year, month, 1)
    const lastDay = new Date(year, month + 1, 0)
    
    const daysInMonth = lastDay.getDate()
    const startOffset = firstDay.getDay() // 0 is Sunday
    
    const days = []
    
    // Previous month filler days
    const prevMonthLastDay = new Date(year, month, 0).getDate()
    for (let i = startOffset - 1; i >= 0; i--) {
      days.push({
        date: new Date(year, month - 1, prevMonthLastDay - i),
        isCurrentMonth: false
      })
    }
    
    // Current month days
    for (let i = 1; i <= daysInMonth; i++) {
      days.push({
        date: new Date(year, month, i),
        isCurrentMonth: true
      })
    }
    
    // Next month filler days to complete grid (6 rows of 7 = 42 cells)
    const remaining = 42 - days.length
    for (let i = 1; i <= remaining; i++) {
      days.push({
        date: new Date(year, month + 1, i),
        isCurrentMonth: false
      })
    }
    
    return days
  }, [currentMonth])

  // Get meetings scheduled on a specific calendar day
  const getDayMeetings = (d: Date) => {
    const dStr = d.toDateString()
    return scheduledMeetings.filter(m => new Date(m.startTime).toDateString() === dStr)
  }

  // Selected day meetings list
  const selectedDayMeetings = useMemo(() => {
    if (!selectedCalendarDate) return []
    return getDayMeetings(selectedCalendarDate)
  }, [selectedCalendarDate, scheduledMeetings])

  // Move Calendar Month
  const nextMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1))
  const prevMonth = () => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1))

  // Render detail view if a recording is selected
  if (selectedMeeting) {
    return <MeetingDetail meeting={selectedMeeting} onBack={() => setSelectedId(null)} />
  }

  return (
    <div className="page-shell flex h-full flex-col overflow-hidden">
      {/* Sticky header and KPI Strip */}
      <header className="shrink-0 pt-6 px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground/90">Meetings & Planner</h1>
            <p className="text-[12px] text-muted-foreground/80">Manage upcoming sessions and scheduled Zoho calls</p>
          </div>
          <div className="flex items-center gap-2">
            {onStartNewMeeting && (
              <Button
                onClick={onStartNewMeeting}
                size="sm"
                variant="outline"
                className="h-10 px-[18px] py-[10px] rounded-sm border-gray-500/30 hover:bg-black/5 dark:bg-white/5 font-medium text-foreground transition-all duration-200"
              >
                <span className="w-2 h-2 rounded-full bg-red-500 mr-2 animate-pulse" />
                Record Session
              </Button>
            )}
            <Button
              onClick={() => {
                setModalMode('create')
                setEditingMeeting(null)
                setIsModalOpen(true)
              }}
              size="sm"
              className="h-10 px-[18px] py-[10px] rounded-sm bg-gradient-to-r from-primary to-primary/95 font-medium text-primary-foreground hover:opacity-95 transition-all duration-200"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Schedule Meeting
            </Button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="flex w-full flex-wrap lg:flex-nowrap items-stretch border-t border-b border-gray-500/20">
          <div className="w-1/2 lg:flex-1 flex flex-col py-4 pr-4">
            <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground/80">Upcoming Today</span>
            <span className="text-[32px] font-bold text-foreground/90 mt-1 leading-none">{kpis.upcomingToday}</span>
            <span className="text-[10px] text-muted-foreground mt-1.5 flex items-center gap-1">
              <span className="text-emerald-500">↑ 12%</span> vs last week
            </span>
          </div>
          <div className="w-1/2 lg:flex-1 flex flex-col py-4 lg:pl-6 lg:pr-4 border-l border-gray-500/15">
            <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground/80">This Week</span>
            <span className="text-[32px] font-bold text-foreground/90 mt-1 leading-none">{kpis.thisWeek}</span>
            <span className="text-[10px] text-muted-foreground mt-1.5 flex items-center gap-1">
              <span className="text-red-500">↓ 4%</span> vs last week
            </span>
          </div>
          <div className="w-1/2 lg:flex-1 flex flex-col py-4 pr-4 lg:pl-6 border-t lg:border-t-0 border-gray-500/15 border-l-0 lg:border-l border-gray-500/15">
            <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground/80">Total Scheduled</span>
            <span className="text-[32px] font-bold text-foreground/90 mt-1 leading-none">{kpis.totalScheduled}</span>
            <span className="text-[10px] text-muted-foreground mt-1.5 flex items-center gap-1">
              <span className="text-emerald-500">+3</span> vs last week
            </span>
          </div>
          <div className="w-1/2 lg:flex-1 flex flex-col py-4 lg:pl-6 border-t lg:border-t-0 border-gray-500/15 border-l-0 lg:border-l border-gray-500/15 justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground/80">Zoho Integration</span>
              <div className="flex items-center mt-1.5">
                {kpis.zohoConnected ? (
                  <>
                    <span className="relative flex h-2 w-2 mr-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-500">
                      Connected
                    </span>
                  </>
                ) : (
                  <>
                    <span className="w-2 h-2 rounded-full bg-muted-foreground/40 mr-2" />
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Disconnected
                    </span>
                  </>
                )}
              </div>
            </div>
            <span className="text-[10px] text-muted-foreground mt-1.5 block">Zoho Meeting</span>
          </div>
        </div>
      </header>

      {/* Tabs and Toggles Toolbar */}
      <div className="shrink-0 flex items-end justify-between border-b border-gray-500/20 px-6 lg:px-8 mt-4 gap-4">
        <div className="flex">
          <button
            onClick={() => {
              setActiveTab('upcoming')
              setCurrentPage(1)
            }}
            className={`px-2 lg:px-4 py-3 text-sm font-medium tracking-wide transition-all border-b-[3px] ${
              activeTab === 'upcoming'
                ? 'border-primary text-primary opacity-100'
                : 'border-transparent text-muted-foreground opacity-50 hover:opacity-100 hover:text-foreground'
            }`}
          >
            Upcoming
          </button>
          <button
            onClick={() => {
              setActiveTab('threads')
              setCurrentPage(1)
            }}
            className={`px-2 lg:px-4 py-3 text-sm font-medium tracking-wide transition-all border-b-[3px] ${
              activeTab === 'threads'
                ? 'border-primary text-primary opacity-100'
                : 'border-transparent text-muted-foreground opacity-50 hover:opacity-100 hover:text-foreground'
            }`}
          >
            Threads
          </button>
        </div>

        {/* View switcher */}
        {activeTab !== 'threads' && (
          <div className="flex items-center mb-2 border border-gray-500/20 rounded-full p-0.5 bg-black/[0.02] dark:bg-white/[0.02]">
            <button
              onClick={() => setViewMode('calendar')}
              className={`w-[80px] py-1.5 text-xs font-medium tracking-wide transition-all duration-150 text-center rounded-full ${
                viewMode === 'calendar'
                  ? 'bg-black/10 dark:bg-white/10 text-foreground shadow-sm'
                  : 'bg-transparent text-muted-foreground hover:text-foreground opacity-70 hover:opacity-100'
              }`}
              title="Calendar View"
            >
              Calendar
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`w-[80px] py-1.5 text-xs font-medium tracking-wide transition-all duration-150 text-center rounded-full ${
                viewMode === 'table'
                  ? 'bg-black/10 dark:bg-white/10 text-foreground shadow-sm'
                  : 'bg-transparent text-muted-foreground hover:text-foreground opacity-70 hover:opacity-100'
              }`}
              title="Table View"
            >
              Table
            </button>
          </div>
        )}
      </div>

      {/* Main content grid */}
      {activeTab === 'threads' ? (
        <ThreadsWorkspace onOpenMeeting={(id) => setSelectedId(id)} />
      ) : (
        <ScrollArea className="flex-1 min-h-0 bg-transparent">
          <div className="w-full h-full flex flex-col p-6 lg:p-8">
          {scheduledMeetings.length === 0 ? (
            <div className="flex flex-col items-center justify-center flex-1 py-20 lg:py-32 text-center w-full px-6">
              <motion.div 
                initial={{ opacity: 0, y: 20, scale: 0.95 }} 
                animate={{ opacity: 1, y: 0, scale: 1 }} 
                transition={{ type: "spring", stiffness: 100, damping: 20 }}
                className="relative group max-w-md w-full bg-card/20 backdrop-blur-xl border border-white/5 rounded-3xl p-10 lg:p-12 flex flex-col items-center overflow-hidden hover:border-white/10 transition-all hover:bg-card/40 shadow-2xl shadow-black/20"
              >
                <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-700" />
                <div className="h-20 w-20 rounded-3xl bg-primary/10 border border-primary/20 flex items-center justify-center mb-6 relative z-10 shadow-[0_0_40px_rgba(var(--primary),0.15)] group-hover:scale-110 transition-transform duration-500 ease-out">
                  <Calendar className="h-10 w-10 text-primary" />
                </div>
                <h3 className="text-2xl font-bold text-foreground/95 mb-3 relative z-10 tracking-tight">Schedule Your First Meeting</h3>
                <p className="text-sm text-muted-foreground/70 max-w-[320px] mb-8 relative z-10 leading-relaxed">
                  Create a scheduled call or connect your Zoho Meeting credential to synchronize and prepare for client reviews.
                </p>
                <Button
                  onClick={() => {
                    setModalMode('create')
                    setEditingMeeting(null)
                    setIsModalOpen(true)
                  }}
                  className="rounded-xl bg-primary text-primary-foreground font-semibold px-8 py-6 h-auto text-base shadow-[0_0_20px_rgba(var(--primary),0.2)] hover:shadow-[0_0_40px_rgba(var(--primary),0.4)] transition-all duration-300 hover:scale-[1.03] border border-primary/20 relative z-10 w-full max-w-[240px]"
                >
                  <Plus className="h-5 w-5 mr-2" />
                  Schedule Meeting
                </Button>
              </motion.div>
            </div>
          ) : (
            <>
              {/* TABLE VIEW */}
              {viewMode === 'table' && (
                <div className="flex-1 flex flex-col w-full overflow-hidden">
                  <div className="overflow-x-auto flex-1">
                    <table className="w-full border-collapse text-left text-xs lg:text-sm">
                      <thead className="bg-black/[0.03] dark:bg-white/[0.03] dark:bg-black/[0.03] dark:bg-white/[0.03]">
                        <tr className="text-muted-foreground/80 font-medium uppercase tracking-[0.08em] text-[11px] border-b border-b-gray-500/40">
                          <th className="group/th px-4 py-3 border-r border-gray-500/30 cursor-pointer hover:text-foreground transition-colors w-1/4" onClick={() => toggleSort('name')}>
                            <div className="flex items-center gap-1">
                              Meeting Name
                              {sortField === 'name' ? (
                                sortOrder === 'asc' ? ' ↑' : ' ↓'
                              ) : (
                                <ArrowUpDown className="h-3 w-3 opacity-0 group-hover/th:opacity-50 transition-opacity" />
                              )}
                            </div>
                          </th>
                          <th className="group/th px-4 py-3 border-r border-gray-500/30 cursor-pointer hover:text-foreground transition-colors" onClick={() => toggleSort('date')}>
                            <div className="flex items-center gap-1">
                              Date & Time
                              {sortField === 'date' ? (
                                sortOrder === 'asc' ? ' ↑' : ' ↓'
                              ) : (
                                <ArrowUpDown className="h-3 w-3 opacity-0 group-hover/th:opacity-50 transition-opacity" />
                              )}
                            </div>
                          </th>
                          <th className="px-4 py-3 border-r border-gray-500/30 text-center hidden md:table-cell">Duration</th>
                          <th className="px-4 py-3 border-r border-gray-500/30 hidden md:table-cell">Platform</th>
                          <th className="px-4 py-3 border-r border-gray-500/30 text-center hidden lg:table-cell">Participants</th>
                          <th className="px-4 py-3 border-r border-gray-500/30 text-center">Status</th>
                          <th className="px-4 py-3 border-r border-gray-500/30 text-center hidden md:table-cell">Link</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedMeetings.map(item => {
                          const status = getMeetingStatus(item)
                          const hasRecord = meetings.some(rec => 
                            (rec.zohoMeetingJoinLink && rec.zohoMeetingJoinLink === item.meetingLink) ||
                            rec.title.toLowerCase() === item.title.toLowerCase()
                          )

                          return (
                            <tr key={item.id} className="group hover:bg-black/[0.04] dark:bg-white/[0.04] transition-colors h-[52px]">
                              <td className="px-4 py-3.5 border-r border-b border-gray-500/30 relative overflow-hidden">
                                <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-primary scale-y-0 group-hover:scale-y-100 transition-transform duration-100" />
                                <span
                                  onClick={() => status === 'Completed' && handleViewMeetingDetail(item)}
                                  className={`text-sm font-normal text-foreground/90 transition-colors block ${
                                    status === 'Completed' && hasRecord ? 'cursor-pointer hover:text-primary hover:underline font-semibold' : ''
                                  }`}
                                >
                                  {item.title}
                                </span>
                                <span className="inline-block text-[10px] bg-primary/10 border border-primary/20 text-primary px-1.5 py-0.5 rounded-full mt-1.5 font-medium">
                                  {inferMeetingType(item.title)}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 border-r border-b border-gray-500/30">
                                <div className="text-[13px] font-normal text-foreground/85">
                                  {new Date(item.startTime).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                </div>
                                <div className="text-[12px] text-muted-foreground mt-0.5">
                                  {new Date(item.startTime).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 border-r border-b border-gray-500/30 text-center text-muted-foreground hidden md:table-cell">
                                <div className="flex items-center justify-center gap-1.5 text-xs">
                                  <Clock className="h-3.5 w-3.5 text-muted-foreground/80" />
                                  {item.durationMinutes ? `${item.durationMinutes} min` : '30 min'}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 border-r border-b border-gray-500/30 hidden md:table-cell">
                                <span className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${getTextColorForPlatform(item.platform)}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${getDotColorForPlatform(item.platform)}`} />
                                  {item.platform}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 border-r border-b border-gray-500/30 text-center hidden lg:table-cell">
                                {renderAvatarStack(item.attendees)}
                              </td>
                              <td className="px-4 py-3.5 border-r border-b border-gray-500/30 text-center">
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${getStatusPillClass(status)}`}>
                                  {status}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 border-r border-b border-gray-500/30 text-center hidden md:table-cell">
                                {item.meetingLink ? (
                                  <button
                                    onClick={() => handleOpenJoinLink(item.meetingLink)}
                                    className="inline-flex p-1.5 rounded-sm transition-all group/btn"
                                    title="Join Meeting"
                                  >
                                    <ExternalLink className="h-[18px] w-[18px] text-muted-foreground group-hover/btn:text-primary transition-colors" />
                                  </button>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3.5 border-b border-gray-500/30 text-right space-x-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalMode('edit')
                                    setEditingMeeting(item)
                                    setIsModalOpen(true)
                                  }}
                                  className="text-muted-foreground opacity-40 group-hover:opacity-100 hover:text-primary transition-opacity"
                                  title="Edit Meeting"
                                >
                                  <Pencil className="h-4 w-4 inline-block" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const c = window.confirm(`Cancel/Delete scheduled meeting "${item.title}"?`)
                                    if (c) {
                                      removeScheduledMeeting(item.id)
                                      toast.success('Meeting deleted successfully')
                                      triggerSync().catch(() => {})
                                    }
                                  }}
                                  className="text-muted-foreground opacity-40 group-hover:opacity-100 hover:text-destructive transition-opacity"
                                  title="Cancel/Delete Meeting"
                                >
                                  <Trash2 className="h-4 w-4 inline-block" />
                                </button>
                              </td>
                            </tr>
                          )
                        })}

                        {/* Add another meeting dashed row */}
                        <tr
                          onClick={() => {
                            setModalMode('create')
                            setEditingMeeting(null)
                            setIsModalOpen(true)
                          }}
                          className="h-[52px] cursor-pointer hover:bg-black/[0.02] dark:bg-white/[0.02] transition-colors border-b border-gray-500/30"
                        >
                          <td colSpan={8} className="text-center py-4 text-xs text-muted-foreground hover:text-foreground font-medium border-t border-dashed border-gray-500/30">
                            + Add another meeting
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Table Pagination bar */}
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between p-4 border-t border-gray-500/20 text-xs text-muted-foreground bg-black/[0.02] dark:bg-white/[0.02]">
                      <span>
                        Page <strong>{currentPage}</strong> of {totalPages} ({sortedMeetings.length} meetings)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          disabled={currentPage === 1}
                          onClick={() => setCurrentPage(c => c - 1)}
                          className="px-3 py-1.5 rounded-sm border border-gray-500/20 hover:bg-black/10 dark:bg-white/10 disabled:opacity-40 transition-colors"
                        >
                          Prev
                        </button>
                        <button
                          disabled={currentPage === totalPages}
                          onClick={() => setCurrentPage(c => c + 1)}
                          className="px-3 py-1.5 rounded-sm border border-gray-500/20 hover:bg-black/10 dark:bg-white/10 disabled:opacity-40 transition-colors"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* CALENDAR VIEW */}
              {viewMode === 'calendar' && (
                <div className="flex flex-col lg:flex-row w-full h-full">
                  {/* Monthly calendar widget */}
                  <div className="w-full lg:w-[55%] flex flex-col lg:border-r border-gray-500/20">
                    {/* Header */}
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-500/20">
                      <h3 className="text-lg font-semibold tracking-wide text-foreground/90 uppercase">
                        {currentMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
                      </h3>
                      <div className="flex items-center gap-2">
                        <button onClick={prevMonth} className="w-8 h-8 rounded-full border border-gray-500/20 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-black/5 dark:bg-white/5 transition-all">
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button onClick={nextMonth} className="w-8 h-8 rounded-full border border-gray-500/20 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-black/5 dark:bg-white/5 transition-all">
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Week headers */}
                    <div className="grid grid-cols-7 text-center font-semibold text-muted-foreground/80 text-[11px] tracking-widest uppercase border-t border-b border-gray-500/20 py-2">
                      <span className="border-r border-gray-500/20">Sun</span>
                      <span className="border-r border-gray-500/20">Mon</span>
                      <span className="border-r border-gray-500/20">Tue</span>
                      <span className="border-r border-gray-500/20">Wed</span>
                      <span className="border-r border-gray-500/20">Thu</span>
                      <span className="border-r border-gray-500/20">Fri</span>
                      <span>Sat</span>
                    </div>

                    {/* Day Grid */}
                    <div className="grid grid-cols-7 flex-1 auto-rows-fr">
                      {calendarDays.map((dObj, idx) => {
                        const dayMeetings = getDayMeetings(dObj.date)
                        const isSelected = selectedCalendarDate?.toDateString() === dObj.date.toDateString()
                        const isToday = new Date().toDateString() === dObj.date.toDateString()

                        return (
                          <div
                            key={idx}
                            onClick={() => setSelectedCalendarDate(dObj.date)}
                            className={`min-h-[100px] p-2 border-b border-r border-black/[0.1] dark:border-white/[0.1] flex flex-col justify-between transition-colors cursor-pointer ${
                              dObj.isCurrentMonth
                                ? 'text-foreground/80 hover:bg-black/[0.04] dark:bg-white/[0.04]'
                                : 'text-muted-foreground/40 hover:bg-black/[0.02] dark:bg-white/[0.02]'
                            } ${
                              isSelected ? 'bg-black/[0.08] dark:bg-white/[0.08]' : ''
                            }`}
                          >
                            <div className="flex justify-between items-start">
                              <span className={`text-[13px] font-semibold flex items-center justify-center w-6 h-6 ${
                                isToday ? 'bg-primary text-white rounded-full' : ''
                              }`}>
                                {dObj.date.getDate()}
                              </span>
                            </div>
                            {/* Dot Indicators */}
                            <div className="flex items-center justify-center gap-1.5 mt-2 flex-wrap">
                              {dayMeetings.slice(0, 2).map((item, dIdx) => {
                                const status = getMeetingStatus(item)
                                return (
                                  <span
                                    key={dIdx}
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      status === 'Cancelled' ? 'bg-red-500' :
                                      status === 'In Progress' ? 'bg-amber-500' : 'bg-primary'
                                    }`}
                                  />
                                )
                              })}
                              {dayMeetings.length > 2 && (
                                <span className="text-[9px] text-muted-foreground font-semibold leading-none">+{dayMeetings.length - 2}</span>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Selected Calendar Day Panel */}
                  <div className="w-full lg:w-[45%] flex flex-col">
                    <div className="px-6 py-4 border-b border-gray-500/20">
                      <h3 className="text-[12px] font-semibold tracking-wider text-foreground/90 uppercase border-l-[3px] border-primary pl-3">
                        Meetings on {selectedCalendarDate?.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </h3>
                    </div>

                    {selectedDayMeetings.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center py-16 text-center text-xs text-muted-foreground">
                        <CalendarClock className="h-10 w-10 text-muted-foreground/30 mb-3" />
                        No meetings scheduled for this day.
                      </div>
                    ) : (
                      <div className="flex-1 overflow-y-auto">
                        {selectedDayMeetings.map(item => {
                          const status = getMeetingStatus(item)
                          const hasRecord = meetings.some(rec => 
                            (rec.zohoMeetingJoinLink && rec.zohoMeetingJoinLink === item.meetingLink) ||
                            rec.title.toLowerCase() === item.title.toLowerCase()
                          )

                          return (
                            <div key={item.id} className="p-5 border-b border-gray-500/20 hover:bg-black/[0.01] dark:bg-white/[0.01] transition-colors group relative">
                              {/* Ghost Action buttons top right */}
                              <div className="absolute top-4 right-4 flex items-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity z-10">
                                <button
                                  onClick={() => {
                                    setModalMode('edit')
                                    setEditingMeeting(item)
                                    setIsModalOpen(true)
                                  }}
                                  className="p-1.5 text-muted-foreground hover:text-primary hover:bg-black/5 dark:bg-white/5 rounded-sm transition-all"
                                  title="Edit Meeting"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={() => {
                                    const c = window.confirm(`Cancel/Delete meeting "${item.title}"?`)
                                    if (c) {
                                      removeScheduledMeeting(item.id)
                                      toast.success('Meeting deleted')
                                      triggerSync().catch(() => {})
                                    }
                                  }}
                                  className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-black/5 dark:bg-white/5 rounded-sm transition-all"
                                  title="Delete Meeting"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>

                              <div className="pr-16 mb-2">
                                <span
                                  onClick={() => status === 'Completed' && handleViewMeetingDetail(item)}
                                  className={`text-[15px] font-semibold text-foreground/90 transition-colors block leading-snug ${
                                    status === 'Completed' && hasRecord ? 'cursor-pointer hover:text-primary hover:underline' : ''
                                  }`}
                                >
                                  {item.title}
                                </span>
                              </div>
                              
                              <div className="flex flex-wrap gap-3 items-center mb-3">
                                <span className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${getTextColorForPlatform(item.platform)}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full ${getDotColorForPlatform(item.platform)}`} />
                                  {item.platform}
                                </span>
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${getStatusPillClass(status)}`}>
                                  {status}
                                </span>
                              </div>

                              {/* Stat chips in a row */}
                              <div className="flex flex-wrap gap-2 text-xs mb-3">
                                <div className="flex items-center gap-1.5 border border-gray-500/20 px-2 py-1 text-[11px] rounded-none text-muted-foreground bg-black/[0.01] dark:bg-white/[0.01]">
                                  <Clock className="h-3 w-3 text-muted-foreground/80" />
                                  <span>{new Date(item.startTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}</span>
                                </div>
                                <div className="flex items-center gap-1.5 border border-gray-500/20 px-2 py-1 text-[11px] rounded-none text-muted-foreground bg-black/[0.01] dark:bg-white/[0.01]">
                                  <Timer className="h-3 w-3 text-muted-foreground/80" />
                                  <span>{item.durationMinutes || '30'} min</span>
                                </div>
                                <div className="flex items-center gap-1.5 border border-gray-500/20 px-2 py-1 text-[11px] rounded-none text-muted-foreground bg-black/[0.01] dark:bg-white/[0.01] max-w-[150px] truncate">
                                  <Users className="h-3 w-3 text-muted-foreground/80" />
                                  <span className="truncate">{item.attendees.length > 0 ? `${item.attendees.length} people` : 'No attendees'}</span>
                                </div>
                              </div>

                              <TruncatedDescription text={item.description || ''} />

                              {item.meetingLink && (
                                <Button
                                  onClick={() => handleOpenJoinLink(item.meetingLink)}
                                  size="sm"
                                  className="w-full rounded-sm h-10 text-xs bg-gradient-to-r from-primary to-primary/95 text-primary-foreground hover:opacity-95 transition-all font-semibold mt-2"
                                >
                                  <ExternalLink className="h-3.5 w-3.5 mr-2" />
                                  Join Meeting
                                </Button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </ScrollArea>
      )}

      {/* CREATE / EDIT MEETING MODAL */}
      {isModalOpen && (
        <CreateMeetingModal
          mode={modalMode}
          meeting={editingMeeting}
          onClose={() => setIsModalOpen(false)}
          onSave={(payload) => {
            if (modalMode === 'create') {
              addScheduledMeeting(payload)
            } else if (editingMeeting) {
              updateScheduledMeeting(editingMeeting.id, payload)
              toast.success('Meeting updated successfully!')
            }
            setIsModalOpen(false)
            triggerSync().catch(() => {})
          }}
        />
      )}
    </div>
  )
}

function getTextColorForPlatform(plat: string): string {
  const p = plat.toLowerCase()
  if (p.includes('zoho')) return 'text-blue-500'
  if (p.includes('google') || p.includes('meet')) return 'text-emerald-500'
  if (p.includes('zoom')) return 'text-violet-500'
  if (p.includes('teams')) return 'text-indigo-500'
  return 'text-muted-foreground'
}

function getDotColorForPlatform(plat: string): string {
  const p = plat.toLowerCase()
  if (p.includes('zoho')) return 'bg-blue-500'
  if (p.includes('google') || p.includes('meet')) return 'bg-emerald-500'
  if (p.includes('zoom')) return 'bg-violet-500'
  if (p.includes('teams')) return 'bg-indigo-500'
  return 'bg-muted-foreground'
}

function getStatusPillClass(status: string): string {
  if (status === 'Upcoming') return 'bg-emerald-500/10 text-emerald-500'
  if (status === 'In Progress') return 'bg-amber-500/10 text-amber-500'
  if (status === 'Cancelled') return 'bg-red-500/10 text-red-500'
  return 'bg-gray-500/10 text-muted-foreground'
}

function inferMeetingType(title: string): string {
  const t = title.toLowerCase();
  if (t.includes('sprint')) return 'Sprint Review';
  if (t.includes('requirement') || t.includes('gathering') || t.includes('fsd') || t.includes('brd')) return 'Requirement Gathering';
  if (t.includes('client') || t.includes('review')) return 'Client Review';
  if (t.includes('standup') || t.includes('daily') || t.includes('internal')) return 'Internal Standup';
  return 'General';
}

function renderAvatarStack(attendees: { name: string; email?: string }[]) {
  if (!attendees || attendees.length === 0) {
    return <span className="text-muted-foreground/80">—</span>;
  }
  const maxAvatars = 3;
  const visibleAttendees = attendees.slice(0, maxAvatars);
  const extraCount = attendees.length - maxAvatars;

  const getInitials = (name: string) => {
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  const getBgColor = (name: string) => {
    const colors = [
      'bg-blue-600',
      'bg-emerald-600',
      'bg-violet-600',
      'bg-indigo-600',
      'bg-amber-600',
      'bg-rose-600',
      'bg-cyan-600',
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const idx = Math.abs(hash) % colors.length;
    return colors[idx];
  };

  return (
    <div className="flex items-center justify-center -space-x-1.5 overflow-hidden">
      {visibleAttendees.map((att, index) => (
        <div
          key={index}
          className={`w-6 h-6 rounded-full border border-background flex items-center justify-center text-[10px] font-bold text-white uppercase shrink-0 ${getBgColor(att.name)}`}
          title={att.name}
        >
          {getInitials(att.name)}
        </div>
      ))}
      {extraCount > 0 && (
        <div className="w-6 h-6 rounded-full border border-background bg-zinc-800 text-[10px] font-bold text-muted-foreground flex items-center justify-center shrink-0">
          +{extraCount}
        </div>
      )}
    </div>
  );
}

function TruncatedDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  if (!text) return null
  const shouldTruncate = text.length > 120

  return (
    <div className="mb-4 text-xs text-muted-foreground/80 leading-relaxed">
      <p className={expanded ? '' : 'line-clamp-3'}>{text}</p>
      {shouldTruncate && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            setExpanded(!expanded)
          }}
          className="text-primary hover:underline mt-1 font-medium text-[11px] focus:outline-none"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}

interface CreateMeetingModalProps {
  mode: 'create' | 'edit'
  meeting: ScheduledMeeting | null
  onClose: () => void
  onSave: (payload: any) => void
}

export function CreateMeetingModal({ mode, meeting, onClose, onSave }: CreateMeetingModalProps) {
  const settings = useSettingsStore()

  const [topic, setTopic] = useState(meeting?.title || '')
  const [platform, setPlatform] = useState(meeting?.platform || 'Google Meet')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [duration, setDuration] = useState('30')
  const [customDuration, setCustomDuration] = useState('45')
  const [participantsText, setParticipantsText] = useState('')
  const [agenda, setAgenda] = useState(meeting?.description || '')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (mode === 'edit' && meeting) {
      const d = new Date(meeting.startTime)
      const yr = d.getFullYear()
      const mo = String(d.getMonth() + 1).padStart(2, '0')
      const dy = String(d.getDate()).padStart(2, '0')
      const hr = String(d.getHours()).padStart(2, '0')
      const mi = String(d.getMinutes()).padStart(2, '0')
      
      setDate(`${yr}-${mo}-${dy}`)
      setTime(`${hr}:${mi}`)
      
      const dur = meeting.durationMinutes || 30
      if ([30, 60, 90, 120].includes(dur)) {
        setDuration(String(dur))
      } else {
        setDuration('custom')
        setCustomDuration(String(dur))
      }
      
      const parts = meeting.attendees.map(a => a.email || a.name).join(', ')
      setParticipantsText(parts)
    }
  }, [mode, meeting])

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

      let joinLink = meeting?.meetingLink || 'https://meet.google.com/mock-link'
      const emails = participantsText
        .split(',')
        .map(e => e.trim())
        .filter(e => e.includes('@'))
      const attendeeList = emails.map(email => ({ name: email.split('@')[0], email }))

      if (platform === 'Zoho Meeting' && settings.zohoZsoid) {
        toast.loading('Synchronizing with Zoho Meeting…', { id: 'zoho-sync' })
        try {
          const zohoSess = await createZohoMeeting(settings.zohoZsoid, {
            topic,
            startTime: startTimeDate,
            duration: selectedDuration,
            timezone: 'Asia/Kolkata',
            participants: emails,
          })
          joinLink = zohoSess.joinLink
          toast.success('Zoho Meeting generated successfully!', { id: 'zoho-sync' })
        } catch (err: any) {
          toast.error(err.message || 'Zoho creation failed. Scheduled locally.', { id: 'zoho-sync' })
          joinLink = 'https://meeting.zoho.in/mock-fallback'
        }
      } else {
        if (platform === 'Zoom') joinLink = 'https://zoom.us/j/999888777'
        else if (platform === 'Teams') joinLink = 'https://teams.microsoft.com/l/meetup-join/mock'
      }

      onSave({
        title: topic,
        description: agenda,
        startTime: startTimeDate.toISOString(),
        meetingLink: joinLink,
        platform: platform,
        attendees: attendeeList,
        durationMinutes: selectedDuration,
        agenda: agenda,
        synced: false
      })
    } catch (err: any) {
      toast.error(err.message || 'Action failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[100] flex items-center justify-center bg-black/20 dark:bg-black/60 backdrop-blur-sm p-4"
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0, y: 15 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 15 }}
          transition={{ type: "spring", stiffness: 350, damping: 25 }}
          className="w-full max-w-lg bg-white dark:bg-[#0B1729] border border-black/10 dark:border-white/10 shadow-2xl dark:shadow-[0_0_50px_rgba(0,0,0,0.5)] rounded-3xl relative overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Subtle top glow */}
          <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-black/10 dark:via-white/20 to-transparent" />
          
          <div className="p-6 border-b border-black/10 dark:border-white/10 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 flex items-center justify-center">
                <Calendar className="h-5 w-5 text-foreground dark:text-white" />
              </div>
              <h3 className="text-xl font-semibold text-foreground dark:text-white tracking-tight">
                {mode === 'create' ? 'Schedule New Meeting' : 'Edit Scheduled Meeting'}
              </h3>
            </div>
            <button onClick={onClose} className="text-muted-foreground dark:text-white/60 hover:text-foreground dark:hover:text-white transition-colors p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10">
              <X className="h-5 w-5" />
            </button>
          </div>
          
          <ScrollArea className="flex-1 overflow-y-auto">
            <form onSubmit={handleSubmit} className="p-6 space-y-6 text-sm">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground dark:text-white/60 mb-2">Meeting Title</label>
                <input
                  type="text"
                  required
                  value={topic}
                  onChange={e => setTopic(e.target.value)}
                  placeholder="e.g. Stakeholder Requirement Sync"
                  className="w-full bg-black/5 dark:bg-[#070e1a] border border-black/20 dark:border-white/20 px-4 py-3.5 text-foreground dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 transition-all placeholder:text-muted-foreground/50 dark:placeholder:text-white/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-5">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground dark:text-white/60 mb-2">Platform</label>
                  <PremiumSelect
                    value={platform}
                    onChange={e => setPlatform(e.target.value)}
                    className="w-full bg-black/5 dark:bg-[#070e1a] border-black/20 dark:border-white/20 text-foreground dark:text-white rounded-xl py-3.5"
                  >
                    <option value="Google Meet">Google Meet</option>
                    {settings.zohoZsoid && <option value="Zoho Meeting">Zoho Meeting</option>}
                    <option value="Zoom">Zoom</option>
                    <option value="Teams">Microsoft Teams</option>
                    <option value="Manual">Other / Manual</option>
                  </PremiumSelect>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground dark:text-white/60 mb-2">Duration</label>
                  <PremiumSelect
                    value={duration}
                    onChange={e => setDuration(e.target.value)}
                    className="w-full bg-black/5 dark:bg-[#070e1a] border-black/20 dark:border-white/20 text-foreground dark:text-white rounded-xl py-3.5"
                  >
                    <option value="30">30 minutes</option>
                    <option value="60">1 hour</option>
                    <option value="90">1.5 hours</option>
                    <option value="120">2 hours</option>
                    <option value="custom">Custom</option>
                  </PremiumSelect>
                </div>
              </div>

              <AnimatePresence>
                {duration === 'custom' && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground dark:text-white/60 mb-2 mt-2">Custom Duration (Minutes)</label>
                    <input
                      type="number"
                      value={customDuration}
                      onChange={e => setCustomDuration(e.target.value)}
                      className="w-full bg-black/5 dark:bg-[#070e1a] border border-black/20 dark:border-white/20 px-4 py-3.5 text-foreground dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 transition-all"
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="grid grid-cols-2 gap-5">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground dark:text-white/60 mb-2">Date</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full bg-black/5 dark:bg-[#070e1a] border border-black/20 dark:border-white/20 px-4 py-3.5 text-foreground dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 transition-all dark:[color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground dark:text-white/60 mb-2">Time</label>
                  <input
                    type="time"
                    required
                    value={time}
                    onChange={e => setTime(e.target.value)}
                    className="w-full bg-black/5 dark:bg-[#070e1a] border border-black/20 dark:border-white/20 px-4 py-3.5 text-foreground dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 transition-all dark:[color-scheme:dark]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground dark:text-white/60 mb-2">Participants (Emails comma separated)</label>
                <input
                  type="text"
                  value={participantsText}
                  onChange={e => setParticipantsText(e.target.value)}
                  placeholder="e.g. dev@fristinetech.com, test@fristinetech.com"
                  className="w-full bg-black/5 dark:bg-[#070e1a] border border-black/20 dark:border-white/20 px-4 py-3.5 text-foreground dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 transition-all placeholder:text-muted-foreground/50 dark:placeholder:text-white/30"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground dark:text-white/60 mb-2">Agenda / Details</label>
                <textarea
                  rows={3}
                  value={agenda}
                  onChange={e => setAgenda(e.target.value)}
                  placeholder="Enter meeting agenda..."
                  className="w-full bg-black/5 dark:bg-[#070e1a] border border-black/20 dark:border-white/20 px-4 py-3.5 text-foreground dark:text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 transition-all resize-none placeholder:text-muted-foreground/50 dark:placeholder:text-white/30"
                />
              </div>
            </form>
          </ScrollArea>

          <div className="p-6 border-t border-black/10 dark:border-white/10 shrink-0">
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl border border-black/20 dark:border-white/20 text-foreground/80 dark:text-white/80 hover:text-foreground dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors font-medium"
              >
                Cancel
              </button>
              <Button
                type="button"
                onClick={handleSubmit}
                disabled={loading}
                className="px-8 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-all shadow-[0_0_15px_rgba(var(--primary),0.3)] hover:shadow-[0_0_30px_rgba(var(--primary),0.5)] hover:scale-[1.02] border border-primary/20"
              >
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : (mode === 'create' ? 'Schedule Call' : 'Save Changes')}
              </Button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}

export function MeetingDetail({ meeting, onBack }: { meeting: MeetingRecord; onBack: () => void }) {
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

export function AIChatPanel({ meeting, transcriptText, onClose }: { meeting: MeetingRecord; transcriptText: string; onClose: () => void }) {
  const [mode, setMode] = useState<AiMode>('chat')

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-transparent">
      <div className="flex shrink-0 items-center justify-between border-b border-black/5 dark:border-white/5 py-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-foreground/90">Ask AI</h2>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 border border-gray-500/20 rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setMode('chat')}
              className={`rounded-lg px-3 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors ${mode === 'chat' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`rounded-lg px-3 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors ${mode === 'live' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Live Voice
            </button>
          </div>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={onClose}>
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
  const [isListening, setIsListening] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const toggleDictation = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast.error('Speech recognition not supported in this browser.')
      return
    }

    if (isListening) {
      if ((window as any)._activeRecognition) {
        try {
          (window as any)._activeRecognition.stop()
        } catch (e) {
          console.error(e)
        }
      }
      setIsListening(false)
      return
    }

    const recognition = new SpeechRecognition()
    recognition.continuous = false
    recognition.interimResults = false
    recognition.lang = 'en-US'

    recognition.onstart = () => {
      setIsListening(true)
      toast.info('Listening for your voice...', { duration: 2000 })
    }

    recognition.onerror = (e: any) => {
      console.error('Speech recognition error:', e)
      setIsListening(false)
      toast.error('Voice dictation failed. Try again.')
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognition.onresult = (event: any) => {
      const resultText = event.results[0][0].transcript
      if (resultText) {
        setInput(prev => {
          const spacing = prev ? ' ' : ''
          return prev + spacing + resultText
        })
      }
    }

    (window as any)._activeRecognition = recognition
    recognition.start()
  }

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
        <div className="py-4 pr-2">
        {messages.length === 0 ? (
          <div className="flex min-h-[22rem] flex-col items-center justify-center gap-2 text-center">
            <Bot className="h-8 w-8 text-muted-foreground/40" />
            <p className="text-xs text-muted-foreground/70">
              Ask anything about this meeting.<br />
              AI answers only from the saved transcript.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg, i) => {
              const isUser = msg.role === 'user'
              return (
                <div key={i} className="flex flex-col gap-1 py-1">
                  <span className={`text-[10px] uppercase font-bold tracking-wider text-muted-foreground/75 ${isUser ? 'text-right' : 'text-left'}`}>
                    {isUser ? 'You' : 'AI'}
                  </span>
                  <div className={`text-[13px] leading-6 text-foreground/90 whitespace-pre-wrap ${isUser ? 'text-right' : 'text-left'}`}>
                    {msg.content || <span className="text-[12px] text-muted-foreground/50 animate-pulse">Thinking…</span>}
                  </div>
                </div>
              )
            })}
            <div ref={bottomRef} />
          </div>
        )}
        </div>
      </ScrollArea>
      <div className="shrink-0 border-t border-black/5 dark:border-white/5 pt-4 mt-2">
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
              className="min-w-0 flex-1 rounded-xl border border-gray-500/20 bg-black/5 dark:bg-white/5 px-3.5 py-2 text-[13px] outline-none focus:border-primary/45 disabled:opacity-50 text-foreground"
              disabled={isStreaming}
            />
            <Button
              type="button"
              size="icon"
              variant={isListening ? 'destructive' : 'outline'}
              onClick={toggleDictation}
              disabled={isStreaming}
              title={isListening ? 'Stop listening' : 'Dictate question with voice'}
              className={`h-9 w-9 shrink-0 transition-all ${isListening ? 'animate-pulse' : ''}`}
            >
              {isListening ? <MicOff className="h-3.5 w-3.5 animate-pulse" /> : <Mic className="h-3.5 w-3.5 text-primary" />}
            </Button>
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

      let captureContext: AudioContext
      try {
        captureContext = new AudioContext({ sampleRate: 16000 })
      } catch (err) {
        console.warn('Could not initialize capture context at 16000Hz, falling back to default', err)
        captureContext = new AudioContext()
      }
      captureContextRef.current = captureContext
      await captureContext.resume()

      const source = captureContext.createMediaStreamSource(stream)
      const processor = captureContext.createScriptProcessor(1024, 1, 1)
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
          media: {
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
  const isUser = role === 'user'
  return (
    <div className="flex flex-col gap-1 py-1">
      <span className={`text-[10px] uppercase font-bold tracking-wider text-muted-foreground/75 ${isUser ? 'text-right' : 'text-left'}`}>
        {isUser ? 'You' : 'AI'}
      </span>
      <div className={`text-[13px] leading-6 text-foreground/90 ${isUser ? 'text-right' : 'text-left'} ${draft ? 'opacity-70 animate-pulse' : ''}`}>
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
    'CRITICAL VOICE RULES: Respond extremely concisely and directly (max 1-2 short sentences). Avoid verbose preambles or repeating back the question. Start speaking the answer immediately.',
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
    const len = samples.length
    const direct = new Int16Array(len)
    for (let index = 0; index < len; index += 1) {
      const val = samples[index]
      const clamped = val < -1 ? -1 : val > 1 ? 1 : val
      direct[index] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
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
    const avg = count > 0 ? sum / count : 0
    const clamped = avg < -1 ? -1 : avg > 1 ? 1 : avg
    result[index] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
  }

  return result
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

interface ThreadsWorkspaceProps {
  onOpenMeeting: (meetingId: string) => void
}

export function ThreadsWorkspace({ onOpenMeeting }: ThreadsWorkspaceProps) {
  const { threads, activeThreadId, setActiveThreadId, createThread, deleteThread } = useThreadStore()
  const moms = useMOMArchiveStore(s => s.moms)
  const meetings = useMeetingStore(s => s.meetings)
  
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [chatOpen, setChatOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const settingsTheme = useSettingsStore(s => s.theme)
  const [isLightTheme, setIsLightTheme] = useState(settingsTheme === 'light')

  const activeThread = useMemo(() => {
    return threads.find(t => t.id === activeThreadId) || null
  }, [threads, activeThreadId])

  const filteredThreads = useMemo(() => {
    if (!searchQuery.trim()) return threads
    const q = searchQuery.toLowerCase()
    return threads.filter(t => 
      t.title.toLowerCase().includes(q) || 
      (t.description || '').toLowerCase().includes(q)
    )
  }, [threads, searchQuery])

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) return
    const id = createThread(newTitle.trim(), newDesc.trim())
    setActiveThreadId(id)
    setNewTitle('')
    setNewDesc('')
    setShowCreateModal(false)
  }

  const formatTimeAgo = (timestamp: number) => {
    const diff = Date.now() - timestamp
    const mins = Math.floor(diff / 60000)
    if (mins < 1) return 'Just now'
    if (mins < 60) return `${mins}m ago`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `${hours}h ago`
    return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })
  }

  const getThreadStatus = (t: typeof threads[0]) => {
    if (t.nodes.length === 0) return { label: 'Draft', color: 'bg-gray-500' }
    
    // Check if any node is not Done
    let hasPending = false
    t.nodes.forEach(node => {
      const m = node.meetingId ? meetings.find(x => x.id === node.meetingId) : null
      if (!m) return
      const hasMOM = moms.some(record => {
        if (!record) return false
        const recordDate = record.meetingDate ? new Date(record.meetingDate).toLocaleDateString() : ''
        const meetingDate = new Date(m.startedAt ?? m.createdAt).toLocaleDateString()
        const recordTitle = (record.title || '').toLowerCase()
        const meetingTitle = (m.title || '').toLowerCase()
        return (recordDate && recordDate === meetingDate)
          || (recordTitle && meetingTitle && recordTitle.includes(meetingTitle))
          || (recordTitle && meetingTitle && meetingTitle.includes(recordTitle))
      })
      if (!hasMOM) hasPending = true
    })
    
    if (hasPending) {
      return { label: 'Active', color: 'bg-amber-400 animate-pulse' }
    }
    return { label: 'Completed', color: 'bg-emerald-400' }
  }

  const getNodeStatus = (meeting: MeetingRecord | null, moms: GeneratedMOMRecord[]) => {
    if (!meeting) return 'Custom'
    const hasMOM = moms.some(record => {
      if (!record) return false
      const recordDate = record.meetingDate ? new Date(record.meetingDate).toLocaleDateString() : ''
      const meetingDate = new Date(meeting.startedAt ?? meeting.createdAt).toLocaleDateString()
      const recordTitle = (record.title || '').toLowerCase()
      const meetingTitle = (meeting.title || '').toLowerCase()
      return (recordDate && recordDate === meetingDate)
        || (recordTitle && meetingTitle && recordTitle.includes(meetingTitle))
        || (recordTitle && meetingTitle && meetingTitle.includes(recordTitle))
    })
    if (hasMOM) return 'Done'
    const isFuture = (meeting.startedAt ?? meeting.createdAt) > Date.now()
    if (isFuture) return 'Follow-up'
    return 'Pending'
  }

  return (
    <div className={`flex flex-1 min-h-0 overflow-hidden transition-colors duration-200 ${
      isLightTheme ? 'bg-slate-50 text-slate-900' : 'bg-[#020617] text-white'
    }`}>
      {/* Sidebar: Threads list */}
      <div className={`w-80 border-r flex flex-col shrink-0 transition-colors duration-200 ${
        isLightTheme 
          ? 'bg-slate-100 border-slate-200 text-slate-800' 
          : 'bg-[#090d16]/80 border-gray-500/20 backdrop-blur-md text-white'
      }`}>
        <div className={`p-4 border-b flex items-center justify-between transition-colors duration-200 ${
          isLightTheme ? 'border-slate-200' : 'border-gray-500/20'
        }`}>
          <h2 className={`text-sm font-semibold tracking-wide uppercase ${isLightTheme ? 'text-slate-500' : 'text-white/70'}`}>Meeting Threads</h2>
          <Button 
            onClick={() => setShowCreateModal(true)} 
            size="sm" 
            className={`h-8 gap-1 text-xs px-2.5 transition-colors ${
              isLightTheme 
                ? 'bg-violet-600 hover:bg-violet-750 border border-violet-500 text-white' 
                : 'bg-primary/20 border border-primary/30 text-white hover:bg-primary/30'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            New Thread
          </Button>
        </div>

        {/* Thread Search Box */}
        <div className={`p-3 border-b transition-colors duration-200 ${
          isLightTheme ? 'border-slate-200' : 'border-gray-500/10'
        }`}>
          <div className="relative">
            <Search className={`absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
              isLightTheme ? 'text-slate-400' : 'text-white/40'
            }`} />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search threads..."
              className={`w-full pl-9 pr-8 py-1.5 text-xs rounded-xl border focus:outline-none transition-colors ${
                isLightTheme 
                  ? 'border-slate-200 bg-white placeholder-slate-450 text-slate-800 focus:border-violet-400' 
                  : 'border-white/10 bg-black/30 placeholder-white/30 text-white focus:border-primary/50'
              }`}
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')} 
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 transition-colors ${
                  isLightTheme ? 'text-slate-400 hover:text-slate-600' : 'text-white/40 hover:text-white'
                }`}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <ScrollArea className="flex-1 min-h-0">
          <div className="p-3 space-y-2">
            {filteredThreads.length === 0 ? (
              <div className={`text-center py-8 text-xs ${isLightTheme ? 'text-slate-400' : 'text-white/40'}`}>
                {searchQuery ? 'No matching threads found.' : 'No threads created yet. Create one to group related meetings.'}
              </div>
            ) : (
              filteredThreads.map(t => {
                const isActive = t.id === activeThreadId
                const statusInfo = getThreadStatus(t)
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
                        ? isLightTheme
                          ? 'border-violet-500 bg-violet-500/10 text-slate-900 shadow-sm'
                          : 'border-primary bg-primary/10 shadow-[0_0_12px_rgba(139,92,246,0.15)] text-white' 
                        : isLightTheme
                          ? 'border-slate-200 bg-white hover:border-slate-350 hover:bg-slate-50 text-slate-700'
                          : 'border-black/5 dark:border-white/5 bg-white/2 hover:border-gray-500/20 hover:bg-black/5 dark:bg-white/5 text-white/80'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="font-semibold text-xs truncate max-w-[160px]" title={t.title}>{t.title}</div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.color}`} />
                        <span className={`text-[8px] font-semibold uppercase ${isLightTheme ? 'text-slate-400' : 'text-white/40'}`}>{statusInfo.label}</span>
                      </div>
                    </div>
                    {t.description && (
                      <div className={`text-[11px] line-clamp-1 ${isLightTheme ? 'text-slate-500' : 'text-white/50'}`}>{t.description}</div>
                    )}
                    <div className={`flex items-center justify-between mt-1 text-[9px] font-medium w-full ${isLightTheme ? 'text-slate-400' : 'text-white/40'}`}>
                      <div className="flex items-center gap-1.5">
                        <span>{t.nodes?.length || 0} nodes</span>
                        <span className={`w-1 h-1 rounded-full ${isLightTheme ? 'bg-slate-300' : 'bg-white/20'}`} />
                        <span>{t.links?.length || 0} links</span>
                      </div>
                      <div>{formatTimeAgo(t.updatedAt || t.createdAt)}</div>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Main Board View */}
      <div className={`flex-1 flex flex-col min-h-0 relative ${isLightTheme ? 'bg-slate-50 text-slate-900' : 'bg-[#020617] text-white'}`}>
        {activeThread ? (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Thread Header - Black background in dark theme, white in light theme */}
            <div className={`border-b px-6 py-4 flex items-center justify-between shrink-0 z-10 transition-colors duration-200 ${
              isLightTheme 
                ? 'bg-white border-slate-200 text-slate-800' 
                : 'bg-black border-white/5 text-white'
            }`}>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold truncate">{activeThread.title}</h2>
                  <Badge variant="outline" className={`px-1.5 py-0 h-4.5 text-[9px] transition-colors ${
                    isLightTheme 
                      ? 'border-slate-200 bg-slate-50 text-slate-600' 
                      : 'border-white/10 bg-white/5 text-white/80'
                  }`}>
                    Thread Board
                  </Badge>
                </div>
                {activeThread.description && (
                  <p className={`text-xs truncate mt-0.5 ${isLightTheme ? 'text-slate-500' : 'text-white/60'}`}>{activeThread.description}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {/* Theme Switcher Toggle */}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsLightTheme(!isLightTheme)}
                  className={`h-8 w-8 rounded-xl transition-colors ${
                    isLightTheme 
                      ? 'text-slate-500 hover:text-slate-800 hover:bg-slate-100' 
                      : 'text-white/60 hover:text-white hover:bg-white/10'
                  }`}
                  title={isLightTheme ? "Switch to Dark Theme" : "Switch to Light Theme"}
                >
                  {isLightTheme ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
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

            {/* Thread Stats Bar - Redesigned with larger numbers & subtle card backgrounds */}
            <div className={`grid grid-cols-4 gap-4 px-6 py-3 border-b shrink-0 transition-colors duration-200 ${
              isLightTheme 
                ? 'bg-slate-100/50 border-slate-200/80' 
                : 'bg-[#070b14]/50 border-white/5'
            }`}>
              <div className={`rounded-xl px-4 py-2.5 flex flex-col shadow-inner transition-all duration-200 ${
                isLightTheme 
                  ? 'bg-white border border-slate-200/60 shadow-sm' 
                  : 'bg-[#0f172a]/40 border border-white/5'
              }`}>
                <span className={`text-[9px] uppercase tracking-wider font-semibold font-sans ${isLightTheme ? 'text-slate-400' : 'text-white/40'}`}>Total Nodes</span>
                <span className={`text-2xl font-extrabold mt-1 leading-none ${isLightTheme ? 'text-slate-800' : 'text-white'}`}>{activeThread.nodes.length}</span>
              </div>
              <div className={`rounded-xl px-4 py-2.5 flex flex-col shadow-inner transition-all duration-200 ${
                isLightTheme 
                  ? 'bg-white border border-slate-200/60 shadow-sm' 
                  : 'bg-[#0f172a]/40 border border-white/5'
              }`}>
                <span className={`text-[9px] uppercase tracking-wider font-semibold font-sans ${isLightTheme ? 'text-slate-400' : 'text-white/40'}`}>Links / Flows</span>
                <span className={`text-2xl font-extrabold mt-1 leading-none ${isLightTheme ? 'text-slate-800' : 'text-white'}`}>{activeThread.links.length}</span>
              </div>
              <div className={`rounded-xl px-4 py-2.5 flex flex-col shadow-inner transition-all duration-200 ${
                isLightTheme 
                  ? 'bg-white border border-slate-200/60 shadow-sm' 
                  : 'bg-[#0f172a]/40 border border-white/5'
              }`}>
                <span className={`text-[9px] uppercase tracking-wider font-semibold font-sans ${isLightTheme ? 'text-slate-400' : 'text-white/40'}`}>Completed</span>
                <span className="text-2xl font-extrabold text-emerald-400 mt-1 leading-none">
                  {activeThread.nodes.filter(n => {
                    const m = (n.meetingId ? meetings.find(x => x.id === n.meetingId) : null) || null
                    return getNodeStatus(m, moms) === 'Done'
                  }).length}
                </span>
              </div>
              <div className={`rounded-xl px-4 py-2.5 flex flex-col shadow-inner transition-all duration-200 ${
                isLightTheme 
                  ? 'bg-white border border-slate-200/60 shadow-sm' 
                  : 'bg-[#0f172a]/40 border border-white/5'
              }`}>
                <span className={`text-[9px] uppercase tracking-wider font-semibold font-sans ${isLightTheme ? 'text-slate-400' : 'text-white/40'}`}>Pending</span>
                <span className="text-2xl font-extrabold text-amber-400 mt-1 leading-none">
                  {activeThread.nodes.filter(n => {
                    const m = (n.meetingId ? meetings.find(x => x.id === n.meetingId) : null) || null
                    return getNodeStatus(m, moms) === 'Pending'
                  }).length}
                </span>
              </div>
            </div>

            {/* Content Split: Canvas + AI Chat panel */}
            <div className="flex-1 flex min-h-0 overflow-hidden relative">
              <MindmapCanvas 
                threadId={activeThread.id} 
                onOpenMeeting={onOpenMeeting} 
                chatOpen={chatOpen}
                onToggleChat={() => setChatOpen(!chatOpen)}
                isLightTheme={isLightTheme}
              />

              {chatOpen && (
                <div className="w-[380px] border-l border-gray-500/20 shrink-0 flex flex-col h-full bg-[#0b1329] z-20">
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
          <div className="w-full max-w-md rounded-2xl border border-gray-500/20 bg-[#0f172a] p-6 shadow-soft-lg animate-in fade-in zoom-in-95 duration-150 text-white">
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
                  className="w-full h-10 px-3 rounded-xl border border-gray-500/20 bg-black/5 dark:bg-white/5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-primary/80 focus:ring-1 focus:ring-primary/80"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/70 mb-1">Description (Optional)</label>
                <textarea 
                  placeholder="Summarize the goal of these connected sessions..."
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  rows={3}
                  className="w-full p-3 rounded-xl border border-gray-500/20 bg-black/5 dark:bg-white/5 text-sm text-white placeholder-white/30 focus:outline-none focus:border-primary/80 focus:ring-1 focus:ring-primary/80 resize-none"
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
      <div className="shrink-0 border-b border-gray-500/20 px-4 py-3 flex items-center justify-between bg-[#0e172a]">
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
                        : 'bg-black/5 dark:bg-white/5 border border-gray-500/20 text-white/90 rounded-tl-none'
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
      <form onSubmit={handleSend} className="shrink-0 p-3 border-t border-gray-500/20 bg-[#0c1324] flex gap-2">
        <input
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder={threadMeetingCount === 0 ? "Link meetings first..." : "Ask Gemini about thread..."}
          disabled={threadMeetingCount === 0 || isStreaming}
          className="flex-1 h-9 px-3 rounded-xl border border-gray-500/20 bg-black/5 dark:bg-white/5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-primary/80 focus:ring-1 focus:ring-primary/80 disabled:opacity-50"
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
