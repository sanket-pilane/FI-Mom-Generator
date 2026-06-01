import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Calendar as CalendarIcon, ChevronLeft, ChevronRight,
  Clock, Plus, Search, Trash2, Video, List, LayoutGrid, Filter, MoreVertical, Edit2, Play, Users, MessageSquare, PlusCircle, Cloud, Timer
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { PremiumSelect } from '@/components/ui/premium-select'
import { useMeetingStore, type MeetingRecord } from '../store/meetingStore'
import { useSettingsStore } from '../store/settingsStore'
import { useScheduledMeetingStore, type ScheduledMeeting } from '../store/scheduledMeetingStore'
import { triggerSync } from '../utils/syncEngine'
import { CreateMeetingModal, MeetingDetail, ThreadsWorkspace } from './MeetingsPage'

// Use a simple tooltip component if needed or raw title tags

interface MeetingsPageProps {
  onStartNewMeeting?: () => void
  selectedMeetingId?: string | null
  onSelectMeeting?: (id: string | null) => void
}

export default function MeetingsPageNew({ onStartNewMeeting, selectedMeetingId, onSelectMeeting }: MeetingsPageProps) {
  const meetings = useMeetingStore(s => s.meetings)
  const scheduledMeetings = useScheduledMeetingStore(s => s.meetings)
  const removeScheduledMeeting = useScheduledMeetingStore(s => s.removeMeeting)
  const settings = useSettingsStore()

  useEffect(() => {
    triggerSync().catch(err => console.error('Failed to trigger sync on Meetings mount:', err))
  }, [])

  // Selection states
  const [localSelectedId, setLocalSelectedId] = useState<string | null>(null)
  const selectedId = selectedMeetingId !== undefined ? selectedMeetingId : localSelectedId
  const setSelectedId = onSelectMeeting !== undefined ? onSelectMeeting : setLocalSelectedId

  const selectedMeeting = useMemo(
    () => meetings.find(m => m.id === selectedId) ?? null,
    [meetings, selectedId]
  )

  const [activeTab, setActiveTab] = useState<'upcoming' | 'threads'>('upcoming')
  const [viewMode, setViewMode] = useState<'calendar' | 'table' | 'agenda'>('calendar')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create')
  const [editingMeeting, setEditingMeeting] = useState<ScheduledMeeting | null>(null)

  // Filters & State
  const [searchQuery, setSearchQuery] = useState('')
  const [filterType, setFilterType] = useState('all')

  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<Date>(new Date())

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

  // Filter scheduled meetings
  const filteredMeetings = useMemo(() => {
    const list = scheduledMeetings.filter(m => getMeetingStatus(m) !== 'Cancelled')
    let result = list

    if (searchQuery) {
      const lower = searchQuery.toLowerCase()
      result = result.filter(m => m.title.toLowerCase().includes(lower) || m.description?.toLowerCase().includes(lower))
    }

    if (filterType === 'today') {
      const todayStr = new Date().toDateString()
      result = result.filter(m => new Date(m.startTime).toDateString() === todayStr)
    } else if (filterType === 'upcoming') {
      const now = Date.now()
      result = result.filter(m => new Date(m.startTime).getTime() >= now)
    }

    // Sort by date asc
    return result.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
  }, [scheduledMeetings, searchQuery, filterType])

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

  // Monthly Calendar Calculations
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear()
    const month = currentMonth.getMonth()
    const firstDay = new Date(year, month, 1)
    const lastDay = new Date(year, month + 1, 0)
    
    const daysInMonth = lastDay.getDate()
    const startOffset = firstDay.getDay()
    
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
    
    // Next month filler days
    const remainingSlots = 42 - days.length
    for (let i = 1; i <= remainingSlots; i++) {
      days.push({
        date: new Date(year, month + 1, i),
        isCurrentMonth: false
      })
    }
    
    return days
  }, [currentMonth])

  // Meetings for selected date
  const selectedDateMeetings = useMemo(() => {
    const targetStr = selectedCalendarDate.toDateString()
    return filteredMeetings.filter(m => new Date(m.startTime).toDateString() === targetStr)
  }, [filteredMeetings, selectedCalendarDate])

  const handleOpenJoinLink = async (url: string) => {
    if (!url) return
    try {
      const { open: openUrl } = await import('@tauri-apps/plugin-shell')
      await openUrl(url)
    } catch (err) {
      window.open(url, '_blank')
    }
  }

  // Render detail view if a completed meeting is selected
  if (selectedMeeting) {
    return <MeetingDetail meeting={selectedMeeting} onBack={() => setSelectedId(null)} />
  }

  return (
    <div className="page-shell flex h-full flex-col overflow-hidden bg-background">
      {/* Top Header Dashboard */}
      <header className="shrink-0 border-b border-black/10 dark:border-white/10 px-6 py-6 bg-black/[0.02] dark:bg-white/[0.02] flex flex-col lg:flex-row gap-6">
        <div className="flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground/95">Planner & Meetings</h1>
          <p className="text-sm text-muted-foreground mt-1">Manage schedules, start recordings, and sync with integrations.</p>
        </div>
        
        {/* KPI Cards */}
        <div className="flex flex-wrap gap-4 lg:justify-end">
          <div className="bg-card border border-black/10 dark:border-white/10 rounded-2xl p-4 shadow-sm min-w-[140px]">
            <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider mb-1">Today</div>
            <div className="text-2xl font-bold text-primary">{kpis.upcomingToday} <span className="text-sm font-medium text-muted-foreground">calls</span></div>
          </div>
          <div className="bg-card border border-black/10 dark:border-white/10 rounded-2xl p-4 shadow-sm min-w-[140px]">
            <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider mb-1">This Week</div>
            <div className="text-2xl font-bold text-foreground">{kpis.thisWeek} <span className="text-sm font-medium text-muted-foreground">calls</span></div>
          </div>
          <div className="bg-card border border-black/10 dark:border-white/10 rounded-2xl p-4 shadow-sm min-w-[160px] flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider mb-1">Zoho Sync</div>
              <div className={`text-sm font-bold ${kpis.zohoConnected ? 'text-emerald-500' : 'text-amber-500'}`}>
                {kpis.zohoConnected ? 'Active' : 'Not Connected'}
              </div>
            </div>
            <div className={`h-8 w-8 rounded-full flex items-center justify-center ${kpis.zohoConnected ? 'bg-emerald-500/10 text-emerald-500' : 'bg-amber-500/10 text-amber-500'}`}>
              <Cloud className="h-4 w-4" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 flex flex-col">
        {/* Toolbar */}
        <div className="shrink-0 border-b border-black/10 dark:border-white/10 px-6 py-3 flex items-center justify-between bg-background">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-1 bg-black/5 dark:bg-white/5 p-1 rounded-xl">
              <button
                onClick={() => setActiveTab('upcoming')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'upcoming' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                Schedule
              </button>
              <button
                onClick={() => setActiveTab('threads')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'threads' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                Threads
              </button>
            </div>

            {activeTab === 'upcoming' && (
              <div className="hidden lg:flex items-center gap-1 bg-black/5 dark:bg-white/5 p-1 rounded-xl">
                <button onClick={() => setViewMode('calendar')} className={`p-1.5 rounded-lg transition-all ${viewMode === 'calendar' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'}`} title="Calendar"><CalendarIcon className="h-4 w-4" /></button>
                <button onClick={() => setViewMode('agenda')} className={`p-1.5 rounded-lg transition-all ${viewMode === 'agenda' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'}`} title="Agenda"><List className="h-4 w-4" /></button>
                <button onClick={() => setViewMode('table')} className={`p-1.5 rounded-lg transition-all ${viewMode === 'table' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'}`} title="Table"><LayoutGrid className="h-4 w-4" /></button>
              </div>
            )}
          </div>

          {activeTab === 'upcoming' && (
            <div className="flex items-center gap-3">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search meetings..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs bg-black/5 dark:bg-white/5 border border-transparent focus:border-primary/50 focus:bg-background rounded-xl outline-none transition-all w-[200px]"
                />
              </div>
              <PremiumSelect value={filterType} onChange={e => setFilterType(e.target.value)} className="w-[120px] !text-xs !py-1.5 !bg-black/5 dark:!bg-white/5 !border-transparent">
                <option value="all">All Dates</option>
                <option value="today">Today</option>
                <option value="upcoming">Upcoming</option>
              </PremiumSelect>
              <Button onClick={() => { setModalMode('create'); setEditingMeeting(null); setIsModalOpen(true); }} size="sm" className="h-8 rounded-xl bg-primary text-primary-foreground font-bold hover:scale-[1.02] transition-all">
                <Plus className="h-3.5 w-3.5 mr-1.5" />
                New Meeting
              </Button>
            </div>
          )}
        </div>

        {/* View Content */}
        <div className="flex-1 min-h-0 bg-black/[0.01] dark:bg-white/[0.01] flex flex-col">
          {activeTab === 'threads' ? (
            <ThreadsWorkspace onOpenMeeting={(id) => setSelectedId(id)} />
          ) : viewMode === 'calendar' ? (
            <div className="h-full flex flex-col lg:flex-row divide-y lg:divide-y-0 lg:divide-x divide-black/10 dark:divide-white/10">
              {/* Calendar Left Panel */}
              <div className="flex-1 p-6 flex flex-col min-h-0">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                    {currentMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
                  </h2>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setCurrentMonth(new Date())} className="h-7 text-xs rounded-lg border-black/10 dark:border-white/10">Today</Button>
                    <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1))} className="h-7 w-7 rounded-lg"><ChevronLeft className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1))} className="h-7 w-7 rounded-lg"><ChevronRight className="h-4 w-4" /></Button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-px bg-black/10 dark:bg-white/10 rounded-2xl overflow-hidden shadow-sm border border-black/10 dark:border-white/10">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                    <div key={day} className="bg-background py-3 text-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{day}</div>
                  ))}
                  {calendarDays.map((dayObj, i) => {
                    const dateStr = dayObj.date.toDateString()
                    const isSelected = selectedCalendarDate.toDateString() === dateStr
                    const isToday = new Date().toDateString() === dateStr
                    const dayMeetings = filteredMeetings.filter(m => new Date(m.startTime).toDateString() === dateStr)

                    return (
                      <div
                        key={i}
                        onClick={() => setSelectedCalendarDate(dayObj.date)}
                        className={`min-h-[100px] bg-background p-2 cursor-pointer transition-colors relative hover:bg-black/5 dark:hover:bg-white/5 ${!dayObj.isCurrentMonth ? 'opacity-40' : ''} ${isSelected ? 'ring-2 ring-primary ring-inset bg-primary/5 dark:bg-primary/10' : ''}`}
                      >
                        <div className="flex justify-between items-start mb-1">
                          <span className={`text-sm font-semibold w-7 h-7 flex items-center justify-center rounded-full ${isToday ? 'bg-primary text-primary-foreground' : 'text-foreground/80'}`}>
                            {dayObj.date.getDate()}
                          </span>
                          {dayMeetings.length > 0 && <span className="text-[9px] font-bold text-muted-foreground px-1">{dayMeetings.length} calls</span>}
                        </div>
                        <div className="space-y-1 mt-2">
                          {dayMeetings.slice(0, 3).map(m => (
                            <div key={m.id} className="text-[10px] px-1.5 py-1 rounded-md bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 truncate font-medium text-foreground/90">
                              {new Date(m.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} {m.title}
                            </div>
                          ))}
                          {dayMeetings.length > 3 && (
                            <div className="text-[9px] font-bold text-muted-foreground px-1.5">+ {dayMeetings.length - 3} more</div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Agenda Right Panel */}
              <div className="w-full lg:w-[380px] shrink-0 bg-background flex flex-col h-full border-l border-black/10 dark:border-white/10">
                <div className="px-6 py-5 border-b border-black/10 dark:border-white/10 flex items-center justify-between">
                  <h3 className="font-bold text-foreground">
                    {selectedCalendarDate.toDateString() === new Date().toDateString() ? 'Today\'s Agenda' : selectedCalendarDate.toLocaleDateString('default', { weekday: 'long', month: 'short', day: 'numeric' })}
                  </h3>
                  <Badge variant="secondary" className="rounded-full text-xs">{selectedDateMeetings.length}</Badge>
                </div>
                <ScrollArea className="flex-1">
                  <div className="p-6 space-y-4">
                    {selectedDateMeetings.length === 0 ? (
                      <div className="text-center py-10">
                        <div className="w-16 h-16 rounded-full bg-black/5 dark:bg-white/5 flex items-center justify-center mx-auto mb-4">
                          <CalendarIcon className="h-6 w-6 text-muted-foreground" />
                        </div>
                        <p className="text-sm font-semibold text-foreground">No meetings scheduled</p>
                        <p className="text-xs text-muted-foreground mt-1 mb-4">Take a break or schedule a new call.</p>
                        <Button onClick={() => { setModalMode('create'); setEditingMeeting(null); setIsModalOpen(true); }} size="sm" variant="outline" className="rounded-xl">Schedule Meeting</Button>
                      </div>
                    ) : (
                      selectedDateMeetings.map(m => (
                        <div key={m.id} className="bg-card border border-black/10 dark:border-white/10 rounded-2xl p-4 shadow-sm hover:shadow-md transition-shadow group relative">
                          <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                            <button onClick={() => { setModalMode('edit'); setEditingMeeting(m); setIsModalOpen(true); }} className="p-1 text-muted-foreground hover:text-foreground rounded"><Edit2 className="h-3.5 w-3.5" /></button>
                            <button onClick={() => removeScheduledMeeting(m.id)} className="p-1 text-muted-foreground hover:text-red-500 rounded"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                          
                          <div className="text-xs font-bold text-primary mb-1">{new Date(m.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                          <h4 className="font-bold text-foreground text-sm pr-12 leading-snug">{m.title}</h4>
                          <div className="flex flex-wrap items-center gap-2 mt-3">
                            <Badge variant="outline" className="text-[9px] font-bold uppercase rounded-full">{m.platform || 'General'}</Badge>
                            <span className="text-[10px] text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" /> {m.durationMinutes || 30} min</span>
                          </div>
                          {m.meetingLink && (
                            <Button onClick={() => handleOpenJoinLink(m.meetingLink)} size="sm" className="w-full mt-4 h-8 rounded-xl bg-slate-900 dark:bg-white/5 hover:bg-slate-800 dark:hover:bg-white/10 text-white dark:text-foreground text-xs font-semibold shadow-none border border-black/10 dark:border-white/10">
                              <Video className="h-3.5 w-3.5 mr-2" /> Join Call
                            </Button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </ScrollArea>
              </div>
            </div>
          ) : viewMode === 'agenda' ? (
            <ScrollArea className="h-full">
              <div className="max-w-3xl mx-auto p-6 lg:p-8 space-y-6">
                {filteredMeetings.length === 0 ? (
                  <div className="text-center py-20">
                    <p className="text-muted-foreground">No meetings found.</p>
                  </div>
                ) : (
                  filteredMeetings.map(m => (
                    <div key={m.id} className="flex gap-6 bg-card border border-black/10 dark:border-white/10 rounded-2xl p-5 shadow-sm relative group">
                      <div className="flex flex-col items-center justify-center shrink-0 w-20 border-r border-black/10 dark:border-white/10 pr-6">
                        <span className="text-xl font-bold text-foreground">{new Date(m.startTime).getDate()}</span>
                        <span className="text-xs font-bold uppercase text-primary">{new Date(m.startTime).toLocaleString('default', { month: 'short' })}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-base text-foreground mb-1 truncate">{m.title}</h4>
                        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {new Date(m.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          <span className="flex items-center gap-1.5"><Video className="h-3.5 w-3.5" /> {m.platform || 'Unknown'}</span>
                          {m.durationMinutes && <span className="flex items-center gap-1.5"><Timer className="h-3.5 w-3.5" /> {m.durationMinutes}m</span>}
                        </div>
                        {m.description && <p className="text-sm text-foreground/70 mt-3 line-clamp-2">{m.description}</p>}
                      </div>
                      <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        {m.meetingLink && (
                          <Button onClick={() => handleOpenJoinLink(m.meetingLink)} size="sm" className="rounded-xl h-8 bg-slate-900 dark:bg-primary text-white dark:text-primary-foreground hover:bg-slate-800 dark:hover:bg-primary/90">Join</Button>
                        )}
                        <Button variant="outline" size="icon" onClick={() => { setModalMode('edit'); setEditingMeeting(m); setIsModalOpen(true); }} className="rounded-xl h-8 w-8"><Edit2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          ) : (
            <ScrollArea className="h-full">
              <div className="p-6">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-black/10 dark:border-white/10 text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="pb-3 font-semibold w-1/3">Meeting Title</th>
                      <th className="pb-3 font-semibold">Date & Time</th>
                      <th className="pb-3 font-semibold">Platform</th>
                      <th className="pb-3 font-semibold">Duration</th>
                      <th className="pb-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {filteredMeetings.map(m => (
                      <tr key={m.id} className="group hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                        <td className="py-4 font-semibold text-foreground">{m.title}</td>
                        <td className="py-4 text-muted-foreground">{new Date(m.startTime).toLocaleString('default', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                        <td className="py-4"><Badge variant="outline" className="rounded-full text-[10px]">{m.platform || 'Unknown'}</Badge></td>
                        <td className="py-4 text-muted-foreground">{m.durationMinutes || 30}m</td>
                        <td className="py-4 text-right space-x-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          {m.meetingLink && <Button size="sm" variant="outline" onClick={() => handleOpenJoinLink(m.meetingLink)} className="h-7 text-xs rounded-lg bg-slate-900 dark:bg-transparent text-white dark:text-foreground border-transparent dark:border-input hover:bg-slate-800 dark:hover:bg-accent dark:hover:text-accent-foreground">Join</Button>}
                          <Button size="icon" variant="ghost" onClick={() => { setModalMode('edit'); setEditingMeeting(m); setIsModalOpen(true); }} className="h-7 w-7 rounded-lg"><Edit2 className="h-3.5 w-3.5" /></Button>
                          <Button size="icon" variant="ghost" onClick={() => removeScheduledMeeting(m.id)} className="h-7 w-7 rounded-lg text-red-500 hover:bg-red-500/10"><Trash2 className="h-3.5 w-3.5" /></Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ScrollArea>
          )}
        </div>
      </div>

      {/* Speed Dial / FAB */}
      <div className="fixed bottom-8 right-24 z-50 group flex flex-col-reverse items-end gap-3">
        <button className="h-14 w-14 rounded-full bg-primary text-primary-foreground shadow-xl flex items-center justify-center hover:scale-105 transition-transform">
          <Plus className="h-6 w-6 group-hover:rotate-45 transition-transform duration-300" />
        </button>
        <div className="flex flex-col-reverse items-end gap-3 opacity-0 translate-y-4 pointer-events-none group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto transition-all duration-300">
          <Button onClick={() => { setModalMode('create'); setIsModalOpen(true); }} className="rounded-full shadow-lg bg-slate-900 dark:bg-card text-white dark:text-foreground border border-black/10 dark:border-white/10 hover:bg-slate-800 dark:hover:bg-accent px-4 py-2 h-auto text-sm font-semibold justify-end gap-3">
            Schedule Meeting <CalendarIcon className="h-4 w-4 text-primary" />
          </Button>
          <Button onClick={onStartNewMeeting} className="rounded-full shadow-lg bg-slate-900 dark:bg-card text-white dark:text-foreground border border-black/10 dark:border-white/10 hover:bg-slate-800 dark:hover:bg-accent px-4 py-2 h-auto text-sm font-semibold justify-end gap-3">
            Record Session <Video className="h-4 w-4 text-red-500" />
          </Button>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <CreateMeetingModal
          mode={modalMode}
          meeting={editingMeeting || undefined}
          onClose={() => setIsModalOpen(false)}
          onSave={payload => {
            if (modalMode === 'create') {
              useScheduledMeetingStore.getState().addMeeting(payload)
            } else if (editingMeeting) {
              useScheduledMeetingStore.getState().updateMeeting(editingMeeting.id, payload)
            }
            setIsModalOpen(false)
          }}
        />
      )}
    </div>
  )
}
