import { useEffect, useState, useMemo } from 'react'
import { toast } from 'sonner'
import {
  ArrowLeft, ChevronLeft, ChevronRight, Clock, Download, Eye, FileText,
  MessageSquare, MoreVertical, Plus, RotateCw, Search, Sparkles, Trash2, X,
  AlertTriangle, CheckCircle2, Check, Edit2, Play, Users, Video, GitBranch, Wand2
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { PremiumSelect } from '@/components/ui/premium-select'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription
} from '@/components/ui/sheet'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem
} from '@/components/ui/dropdown-menu'

import { useMeetingStore, type MeetingRecord } from '../store/meetingStore'
import { useThreadStore } from '../store/threadStore'
import { useMOMArchiveStore, type GeneratedMOMRecord } from '../store/momArchiveStore'
import { useTaskStore } from '../store/taskStore'
import { useMOMStore } from '../store/momStore'
import { useSettingsStore } from '../store/settingsStore'
import { deleteCloudMeeting } from '../utils/cloudMeetings'
import { useTranscriptStore } from '../store/transcriptStore'
import { useBAStore } from '../store/baStore'
import { useSyncStore } from '../store/syncStore'
import { triggerSync } from '../utils/syncEngine'

import { exportMOMToPDF } from '../utils/momExport'
import { formatTranscriptAsTxt } from '../utils/transcriptFormatter'
import { streamLLM, isLLMConfigured } from '../utils/llmClient'

import { AIChatPanel } from './MeetingsPage'

function findRelatedMOM(meeting: MeetingRecord, moms: GeneratedMOMRecord[]) {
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

interface HistoryPageProps {
  selectedMeetingId?: string | null
  onSelectMeeting?: (id: string | null) => void
  setView?: (view: any) => void
  setMomTab?: (tab: 'mom' | 'fsd') => void
}

type SortField = 'date-desc' | 'date-asc' | 'name-asc' | 'name-desc' | 'duration-desc' | 'duration-asc'
type PlatformFilter = 'all' | 'zoho' | 'meet' | 'zoom' | 'teams' | 'manual'
type MomFilter = 'all' | 'generated' | 'none' | 'generating'
type DateFilter = 'all' | '7days' | '30days' | '90days'

export default function HistoryPage({ selectedMeetingId, onSelectMeeting, setView, setMomTab }: HistoryPageProps) {
  const meetings = useMeetingStore(s => s.meetings)
  const isSyncing = useSyncStore(s => s.isSyncing)
  const deleteMeeting = useMeetingStore(s => s.deleteMeeting)
  const updateMeeting = useMeetingStore(s => s.updateMeeting)
  
  const moms = useMOMArchiveStore(s => s.moms)
  const { threads, addNode, deleteNode } = useThreadStore()
  
  const setMOMTranscript = useMOMStore(s => s.setTranscript)
  const resetMOM = useMOMStore(s => s.resetMOM)
  const goToMOMStep = useMOMStore(s => s.goToStep)
  const setGeneratedMOM = useMOMStore(s => s.setGeneratedMOM)
  const settings = useSettingsStore()

  useEffect(() => {
    // Sync is now delayed by 2 mins on startup, and manual sync button added.
  }, [])

  const handleGenerateMOMForRow = (m: MeetingRecord) => {
    setMOMTranscript(
      formatTranscriptAsTxt(m.segments, m.startedAt ?? m.createdAt, settings.defaultAttendees),
      'Current transcript'
    )
    setView?.('mom')
  }

  const handleViewMOMForRow = (relatedMOM: GeneratedMOMRecord, m: MeetingRecord) => {
    setMOMTranscript(
      formatTranscriptAsTxt(m.segments, m.startedAt ?? m.createdAt, settings.defaultAttendees),
      'Current transcript'
    )
    setGeneratedMOM(relatedMOM.mom)
    goToMOMStep('preview')
    setView?.('mom')
  }

  // List State
  const [search, setSearch] = useState('')
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all')
  const [momFilter, setMomFilter] = useState<MomFilter>('all')
  const [dateFilter, setDateFilter] = useState<DateFilter>('all')
  const [sortField, setSortField] = useState<SortField>('date-desc')
  const [currentPage, setCurrentPage] = useState(1)

  const [selectedMeetingIds, setSelectedMeetingIds] = useState<string[]>([])

  const toggleSelectMeeting = (id: string) => {
    setSelectedMeetingIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    )
  }

  const toggleSelectAll = () => {
    const paginatedIds = paginatedMeetings.map(m => m.id)
    const allSelected = paginatedIds.length > 0 && paginatedIds.every(id => selectedMeetingIds.includes(id))
    if (allSelected) {
      setSelectedMeetingIds(prev => prev.filter(id => !paginatedIds.includes(id)))
    } else {
      setSelectedMeetingIds(prev => [...new Set([...prev, ...paginatedIds])])
    }
  }

  const handleGenerateBRDForSelected = () => {
    const selectedMeetings = meetings.filter(m => selectedMeetingIds.includes(m.id))
    const hasAnyTranscripts = selectedMeetings.some(m => m.segments.length > 0 || (m.transcriptText && m.transcriptText.trim().length > 0))
    if (!hasAnyTranscripts) {
      toast.error("None of the selected meetings contain transcripts.")
      return
    }

    const combinedTranscriptText = selectedMeetings
      .map(m => {
        const meetingTitle = m.title || 'Untitled Meeting'
        const meetingDateStr = new Date(m.startedAt ?? m.createdAt).toLocaleDateString('en-IN', {
          day: 'numeric', month: 'short', year: 'numeric',
          hour: '2-digit', minute: '2-digit', hour12: true
        })
        const transcriptBody = m.transcriptText || formatTranscriptAsTxt(m.segments, m.startedAt ?? m.createdAt, [])
        return `=== MEETING: ${meetingTitle} (${meetingDateStr}) ===\n${transcriptBody}\n`
      })
      .join('\n\n')

    // 1. Set combined transcript text in useMOMStore
    setMOMTranscript(combinedTranscriptText, 'Combined transcripts')

    // 2. Initialize BA context
    const firstTitle = selectedMeetings[0]?.title || 'Multi-Meeting Project'
    useBAStore.getState().setContext({
      projectName: firstTitle,
      clientName: 'Various Stakeholders',
      moduleDiscussed: 'Combined Scope',
      agendaTopics: selectedMeetings.map(m => m.title).join(', '),
      knownRequirements: `Extracted from ${selectedMeetings.length} meetings: ` + selectedMeetings.map(m => m.title).join(', ')
    })

    // 3. Set the transcript meeting type to 'requirement_gathering' so FSD tab shows up
    useTranscriptStore.getState().setMeetingContext({
      attendees: [],
      domainTerms: [],
      domainContext: 'Generated from multiple meeting transcripts.',
      meetingType: 'requirement_gathering'
    })

    // 4. Set the MOM page default tab to fsd so it opens directly in FSD mode
    setMomTab?.('fsd')

    // 5. Navigate to MOM Page
    setView?.('mom')

    toast.success('Combined transcripts loaded. Ready to generate BRD.')
  }

  // Selected Meeting object helper
  const activeMeeting = useMemo(() => {
    if (!selectedMeetingId) return null
    return meetings.find(m => m.id === selectedMeetingId) || null
  }, [meetings, selectedMeetingId])

  // Reset pagination on filter changes
  useEffect(() => {
    setCurrentPage(1)
  }, [search, platformFilter, momFilter, dateFilter, sortField])

  // Filtered and Sorted meetings
  const processedMeetings = useMemo(() => {
    let result = [...meetings]

    // 1. Search
    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter(m => 
        (m.title || '').toLowerCase().includes(q) ||
        (m.speakers || []).some(s => s.toLowerCase().includes(q))
      )
    }

    // 2. Platform
    if (platformFilter !== 'all') {
      result = result.filter(m => (m.platform || 'manual').toLowerCase() === platformFilter)
    }

    // 3. MOM status
    if (momFilter !== 'all') {
      result = result.filter(m => {
        const hasMom = !!findRelatedMOM(m, moms)
        if (momFilter === 'generated') return hasMom
        if (momFilter === 'none') return !hasMom
        return false // Generating is mock/transient status
      })
    }

    // 4. Date range
    if (dateFilter !== 'all') {
      const cutoff = Date.now() - (
        dateFilter === '7days' ? 7 * 86400000 :
        dateFilter === '30days' ? 30 * 86400000 :
        90 * 86400000
      )
      result = result.filter(m => (m.startedAt ?? m.createdAt) >= cutoff)
    }

    // 5. Sorting
    result.sort((a, b) => {
      const timeA = a.startedAt ?? a.createdAt
      const timeB = b.startedAt ?? b.createdAt
      
      switch (sortField) {
        case 'date-asc':
          return timeA - timeB
        case 'name-asc':
          return (a.title || '').localeCompare(b.title || '')
        case 'name-desc':
          return (b.title || '').localeCompare(a.title || '')
        case 'duration-desc':
          return b.durationSeconds - a.durationSeconds
        case 'duration-asc':
          return a.durationSeconds - b.durationSeconds
        case 'date-desc':
        default:
          return timeB - timeA
      }
    })

    return result
  }, [meetings, moms, search, platformFilter, momFilter, dateFilter, sortField])

  // Pagination bounds
  const totalPages = Math.ceil(processedMeetings.length / 15) || 1
  const paginatedMeetings = useMemo(() => {
    const start = (currentPage - 1) * 15
    return processedMeetings.slice(start, start + 15)
  }, [processedMeetings, currentPage])

  // Delete handler
  const handleDeleteMeeting = async (id: string, title: string) => {
    if (confirm(`Are you sure you want to delete the meeting "${title || 'Untitled'}"?`)) {
      const meeting = meetings.find(m => m.id === id)
      if (meeting?.cloudId) {
        await deleteCloudMeeting(meeting.cloudId)
      } else {
        await deleteCloudMeeting(id)
      }
      
      deleteMeeting(id)
      setSelectedMeetingIds(prev => prev.filter(x => x !== id))
      toast.success('Meeting deleted successfully')
      if (selectedMeetingId === id) {
        onSelectMeeting?.(null)
      }
    }
  }

  // Edit Details modal state
  const [editMeetingId, setEditMeetingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editPlatform, setEditPlatform] = useState('')
  const [editDurationStr, setEditDurationStr] = useState('')
  
  const handleOpenEdit = (m: MeetingRecord) => {
    setEditMeetingId(m.id)
    setEditTitle(m.title || '')
    setEditPlatform(m.platform || '')
    setEditDurationStr(m.durationSeconds ? Math.round(m.durationSeconds / 60).toString() : '')
  }

  const handleSaveEdit = () => {
    if (!editMeetingId || !editTitle.trim()) return
    const dur = parseInt(editDurationStr)
    updateMeeting(editMeetingId, { 
      title: editTitle.trim(),
      platform: editPlatform.trim() || undefined,
      durationSeconds: !isNaN(dur) && dur > 0 ? dur * 60 : undefined
    })
    setEditMeetingId(null)
    toast.success('Meeting details updated')
  }

  const editModal = (
    <Dialog open={!!editMeetingId} onOpenChange={open => !open && setEditMeetingId(null)}>
      <DialogContent className="sm:max-w-[425px] premium-glass border border-black/10 dark:border-white/10 rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-foreground">Edit Meeting Details</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Title</label>
            <input
              value={editTitle}
              onChange={e => setEditTitle(e.target.value)}
              className="w-full bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 px-3 py-2 text-foreground rounded-xl text-sm focus:outline-none focus:border-primary/50"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Platform</label>
              <PremiumSelect
                value={editPlatform}
                onChange={e => setEditPlatform(e.target.value)}
                className="w-full bg-black/5 dark:bg-white/5 border-black/10 dark:border-white/10 py-2 rounded-xl text-sm"
              >
                <option value="">Unknown</option>
                <option value="Google Meet">Google Meet</option>
                <option value="Zoho Meeting">Zoho Meeting</option>
                <option value="Zoom">Zoom</option>
                <option value="Teams">Microsoft Teams</option>
                <option value="Manual">Manual/Other</option>
              </PremiumSelect>
            </div>
            <div className="grid gap-2">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Duration (min)</label>
              <input
                type="number"
                value={editDurationStr}
                onChange={e => setEditDurationStr(e.target.value)}
                className="w-full bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 px-3 py-2 text-foreground rounded-xl text-sm focus:outline-none focus:border-primary/50"
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setEditMeetingId(null)} className="rounded-xl">Cancel</Button>
          <Button onClick={handleSaveEdit} className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90">Save Changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  if (activeMeeting) {
    return (
      <>
      {editModal}
      <MeetingDetailView
        meeting={activeMeeting}
        moms={moms}
        onBack={() => onSelectMeeting?.(null)}
        onDelete={() => handleDeleteMeeting(activeMeeting.id, activeMeeting.title)}
        onRename={() => handleOpenEdit(activeMeeting)}
        updateMeeting={updateMeeting}
        setMOMTranscript={setMOMTranscript}
        resetMOM={resetMOM}
        goToMOMStep={goToMOMStep}
        setView={setView}
        defaultAttendees={settings.defaultAttendees || []}
      />
      </>
    )
  }

  return (
    <div className="page-shell flex h-full flex-col overflow-hidden w-full min-w-0">
      {editModal}
      {isSyncing && <div className="sync-progress-bar shrink-0" />}
      {/* Top Header Row */}
      <header className="glass shrink-0 border-b border-border/50 px-6 py-4 flex items-center justify-between gap-4">
        <div>
          <h1 className="panel-title text-2xl font-bold tracking-tight text-foreground/90 flex items-center gap-2">
            History
            <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-xs font-semibold bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 text-muted-foreground">
              {meetings.length} recordings
            </Badge>
            <Button
              onClick={() => triggerSync()}
              disabled={isSyncing}
              size="sm"
              variant="outline"
              className={`h-6 px-3 py-0 text-[10px] uppercase font-bold tracking-wider rounded-full ml-2 border transition-colors ${
                isSyncing 
                  ? 'border-[#00D4AA]/20 bg-[#00D4AA]/5 text-[#00D4AA]' 
                  : 'border-primary/20 text-primary hover:bg-primary/10 bg-transparent'
              }`}
            >
              <RotateCw className={`h-3 w-3 mr-1.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing...' : 'Sync to Cloud'}
            </Button>
          </h1>
          <p className="text-sm text-muted-foreground/80">Manage past meeting recordings, summaries, and transcripts</p>
        </div>
        {selectedMeetingIds.length > 0 && (
          <div className="flex items-center gap-3 bg-primary/10 border border-primary/20 rounded-2xl px-4 py-2 animate-in fade-in slide-in-from-top-2 duration-200">
            <span className="text-xs text-foreground/95 font-semibold font-sans">
              {selectedMeetingIds.length} meeting{selectedMeetingIds.length > 1 ? 's' : ''} selected
            </span>
            <Button
              size="sm"
              onClick={handleGenerateBRDForSelected}
              className="bg-primary text-primary-foreground font-bold hover:bg-primary/90 flex items-center gap-1.5 rounded-xl shadow-soft shadow-primary/20 animate-pulse"
            >
              <Wand2 className="h-3.5 w-3.5" />
              Generate BRD
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelectedMeetingIds([])}
              className="text-xs text-muted-foreground hover:text-foreground h-8 px-2 rounded-xl"
            >
              Clear
            </Button>
          </div>
        )}
      </header>

      {/* Grid Toolbar Controls */}
      <div className="glass shrink-0 border-b border-border/50 px-6 py-3 flex flex-wrap items-center justify-between gap-3 bg-black/[0.01] dark:bg-white/[0.01]">
        {/* Search */}
        <div className="relative w-full max-w-xs shrink-0">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground/50" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by topic or speaker..."
            className="w-full pl-9 pr-4 py-1.5 text-xs rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 placeholder-muted-foreground/50 focus:outline-none focus:border-primary/45 transition-colors text-foreground"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/80 hover:text-foreground">
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Filters and sorting */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Platform Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground/80">Platform</span>
            <PremiumSelect
              value={platformFilter}
              onChange={e => setPlatformFilter(e.target.value as any)}
              size="sm"
              className="w-[140px]"
            >
              <option value="all">All Platforms</option>
              <option value="zoho">Zoho</option>
              <option value="meet">Google Meet</option>
              <option value="zoom">Zoom</option>
              <option value="teams">MS Teams</option>
              <option value="manual">Manual/Local</option>
            </PremiumSelect>
          </div>

          {/* MOM Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground/80">MOM Status</span>
            <PremiumSelect
              value={momFilter}
              onChange={e => setMomFilter(e.target.value as any)}
              size="sm"
              className="w-[140px]"
            >
              <option value="all">All Statuses</option>
              <option value="generated">MOM Generated</option>
              <option value="none">No MOM</option>
            </PremiumSelect>
          </div>

          {/* Date Range Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground/80">Time Range</span>
            <PremiumSelect
              value={dateFilter}
              onChange={e => setDateFilter(e.target.value as any)}
              size="sm"
              className="w-[130px]"
            >
              <option value="all">All Time</option>
              <option value="7days">Last 7 Days</option>
              <option value="30days">Last 30 Days</option>
              <option value="90days">Last 90 Days</option>
            </PremiumSelect>
          </div>

          {/* Sort selection */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground/80">Sort By</span>
            <PremiumSelect
              value={sortField}
              onChange={e => setSortField(e.target.value as any)}
              size="sm"
              className="w-[160px]"
            >
              <option value="date-desc">Newest First</option>
              <option value="date-asc">Oldest First</option>
              <option value="name-asc">Name (A-Z)</option>
              <option value="name-desc">Name (Z-A)</option>
              <option value="duration-desc">Duration (Longest)</option>
              <option value="duration-asc">Duration (Shortest)</option>
            </PremiumSelect>
          </div>
        </div>
      </div>

      {/* Grid Content / Table */}
      {/* Full-Width Grid Content Table (Bordered, Native Scrollable Grid) */}
      <div className="flex-1 overflow-y-auto min-h-0 w-full min-w-0 bg-background/5 border-t border-black/10 dark:border-white/10 p-0">
        {paginatedMeetings.length === 0 ? (
          <div className="premium-glass rounded-[2rem] border border-black/5 dark:border-white/5 p-16 text-center max-w-lg mx-auto mt-10">
            <div className="mx-auto w-12 h-12 rounded-full border border-primary/20 bg-primary/10 flex items-center justify-center text-primary mb-4 shadow-soft">
              <Video className="h-6 w-6 animate-pulse" />
            </div>
            <h3 className="text-sm font-bold text-foreground/90 uppercase tracking-wider">No meetings recorded yet</h3>
            <p className="text-xs text-muted-foreground mt-2 max-w-xs mx-auto leading-relaxed">
              Use the Transcript page to start recording meeting audio or upload files to generate insights.
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto border-b border-black/10 dark:border-white/10">
            <table className="w-full text-left border-collapse min-w-[1000px]">
              <thead>
                <tr className="bg-black/[0.02] dark:bg-white/[0.02] text-[10px] font-bold uppercase tracking-wider text-muted-foreground/75">
                  <th className="px-4 py-4 border-b border-r border-l border-black/10 dark:border-white/10 w-[50px] text-center">
                    <input
                      type="checkbox"
                      checked={paginatedMeetings.length > 0 && paginatedMeetings.every(m => selectedMeetingIds.includes(m.id))}
                      onChange={toggleSelectAll}
                      className="rounded border-black/20 dark:border-white/20 bg-background/50 h-3.5 w-3.5 text-primary focus:ring-0 cursor-pointer"
                    />
                  </th>
                  <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 w-[250px]">Meeting Name</th>
                  <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 w-[190px] whitespace-nowrap min-w-[190px]">Date & Time</th>
                  <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">Duration</th>
                  <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">Platform</th>
                  <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">Speakers</th>
                  <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">Thread</th>
                  <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-center">MOM Status</th>
                  <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-right w-1 whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedMeetings.map(m => {
                  const relatedMOM = findRelatedMOM(m, moms)
                  const hasMOM = !!relatedMOM
                  const initialsStack = m.speakers?.slice(0, 3) || []
                  const overflowCount = (m.speakers?.length || 0) - 3

                  return (
                    <tr key={m.id} className="hover:bg-black/[0.01] dark:bg-white/[0.01] transition-colors group">
                      {/* Checkbox column */}
                      <td className="px-4 py-4 border-b border-r border-l border-black/10 dark:border-white/10 text-center">
                        <input
                          type="checkbox"
                          checked={selectedMeetingIds.includes(m.id)}
                          onChange={() => toggleSelectMeeting(m.id)}
                          onClick={e => e.stopPropagation()}
                          className="rounded border-black/20 dark:border-white/20 bg-background/50 h-3.5 w-3.5 text-primary focus:ring-0 cursor-pointer"
                        />
                      </td>
                      {/* Name */}
                      <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">
                        <button
                          onClick={() => onSelectMeeting?.(m.id)}
                          className="text-left font-semibold text-xs text-foreground/90 group-hover:text-primary transition-colors focus:outline-none truncate max-w-[230px] block"
                          title={m.title || 'Untitled Meeting'}
                        >
                          {m.title || 'Untitled Meeting'}
                        </button>
                      </td>

                      {/* Date */}
                      <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 font-mono text-[11px] text-muted-foreground/90 whitespace-nowrap min-w-[190px]">
                        {new Date(m.startedAt ?? m.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric', month: 'short', year: 'numeric',
                          hour: '2-digit', minute: '2-digit', hour12: true
                        })}
                      </td>

                      {/* Duration */}
                      <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-xs font-medium text-foreground/80">
                        {Math.round(m.durationSeconds / 60) || 1} min
                      </td>

                      {/* Platform */}
                      <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">
                        <Badge variant="outline" className={`rounded-full text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 border ${
                          (m.platform || 'manual').toLowerCase() === 'zoho' ? 'border-amber-500/20 bg-amber-500/10 text-amber-500 shadow-soft' :
                          (m.platform || 'manual').toLowerCase() === 'meet' ? 'border-primary/20 bg-primary/10 text-primary shadow-soft' :
                          (m.platform || 'manual').toLowerCase() === 'zoom' ? 'border-blue-500/20 bg-blue-500/10 text-blue-500 shadow-soft' :
                          (m.platform || 'manual').toLowerCase() === 'teams' ? 'border-violet-500/20 bg-violet-500/10 text-violet-500 shadow-soft' :
                          'border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-muted-foreground'
                        }`}>
                          {m.platform || 'Local'}
                        </Badge>
                      </td>

                      {/* Speakers */}
                      <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">
                        <div className="flex items-center -space-x-1.5 overflow-hidden">
                          {initialsStack.map((sp, idx) => (
                            <div
                              key={sp}
                              title={sp}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-card bg-primary/20 text-[9px] font-bold text-white shadow-soft"
                              style={{
                                zIndex: 3 - idx,
                                background: `linear-gradient(135deg, hsl(${idx * 110}, 65%, 45%), hsl(${idx * 110}, 60%, 25%))`
                              }}
                            >
                              {sp.slice(0, 2).toUpperCase()}
                            </div>
                          ))}
                          {overflowCount > 0 && (
                            <div className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-card bg-muted text-[8px] font-semibold text-muted-foreground z-0">
                              +{overflowCount}
                            </div>
                          )}
                          {m.speakers?.length === 0 && <span className="text-[10px] text-muted-foreground/80">—</span>}
                        </div>
                      </td>

                      {/* Thread */}
                      <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">
                        {(() => {
                          const relatedThread = threads.find(t => t.nodes.some(n => n.meetingId === m.id))
                          if (relatedThread) {
                            return (
                              <Badge variant="outline" className="bg-primary/5 border-primary/20 text-primary rounded-full px-2 py-0.5 text-[10px] font-semibold flex items-center gap-1 max-w-[140px] truncate" title={relatedThread.title}>
                                <GitBranch className="h-3 w-3 shrink-0" />
                                <span className="truncate">{relatedThread.title}</span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    const node = relatedThread.nodes.find(n => n.meetingId === m.id)
                                    if (node) deleteNode(relatedThread.id, node.id)
                                    toast.success('Meeting unlinked from thread')
                                  }}
                                  className="hover:text-red-500 font-bold ml-1 text-[11px]"
                                  title="Unlink Thread"
                                >
                                  ×
                                </button>
                              </Badge>
                            )
                          }
                          return (
                            <PremiumSelect
                              value=""
                              onChange={(e) => {
                                const threadId = e.target.value
                                if (threadId) {
                                  addNode(threadId, {
                                    meetingId: m.id,
                                    label: m.title,
                                    x: 150 + Math.random() * 100,
                                    y: 150 + Math.random() * 100,
                                  })
                                  toast.success('Meeting linked to thread')
                                }
                              }}
                              className="w-[125px] h-6 text-[10px] py-0 border-dashed border-muted-foreground/30 hover:border-primary/50 bg-transparent"
                              size="sm"
                            >
                              <option value="">+ Link Thread</option>
                              {threads.map(t => (
                                <option key={t.id} value={t.id}>{t.title}</option>
                              ))}
                            </PremiumSelect>
                          )
                        })()}
                      </td>

                      {/* MOM Status */}
                      <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-center">
                        <Badge variant="outline" className={`rounded-full text-[9px] font-bold uppercase tracking-wider px-2.5 py-0.5 border inline-flex items-center gap-1 ${
                          hasMOM
                            ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-500 shadow-soft'
                            : 'border-black/5 dark:border-white/5 bg-black/[0.01] dark:bg-white/[0.01] text-muted-foreground/80'
                        }`}>
                          <span className={`h-1 w-1 rounded-full ${hasMOM ? 'bg-emerald-500' : 'bg-muted-foreground/60'}`} />
                          {hasMOM ? 'Generated' : 'Not Generated'}
                        </Badge>
                      </td>

                      {/* Actions */}
                      <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-right w-1 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2.5">
                          <button
                            onClick={() => onSelectMeeting?.(m.id)}
                            title="View meeting detail page"
                            className="p-1.5 rounded-lg border border-black/5 dark:border-white/5 bg-black/[0.01] dark:bg-white/[0.01] hover:border-primary/20 hover:bg-black/[0.03] dark:bg-white/[0.03] text-muted-foreground hover:text-foreground transition-all"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>

                          <button
                            onClick={() => handleGenerateMOMForRow(m)}
                            title={hasMOM ? "Re-generate MOM" : "Generate MOM"}
                            className="p-1.5 rounded-lg border border-black/5 dark:border-white/5 bg-black/[0.01] dark:bg-white/[0.01] hover:border-primary/20 hover:bg-black/[0.03] dark:bg-white/[0.03] text-primary hover:text-black dark:hover:text-primary transition-all"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                          </button>

                          {hasMOM && (
                            <button
                              onClick={() => handleViewMOMForRow(relatedMOM, m)}
                              title="View MOM"
                              className="p-1.5 rounded-lg border border-black/5 dark:border-white/5 bg-black/[0.01] dark:bg-white/[0.01] hover:border-emerald-500/20 hover:bg-black/[0.03] dark:bg-white/[0.03] text-emerald-500 hover:text-black dark:hover:text-emerald-400 transition-all"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </button>
                          )}
                          
                          {hasMOM && (
                            <button
                              onClick={() => {
                                exportMOMToPDF(relatedMOM.mom)
                                toast.success('MOM PDF download started')
                              }}
                              title="Download MOM PDF"
                              className="p-1.5 rounded-lg border border-black/5 dark:border-white/5 bg-black/[0.01] dark:bg-white/[0.01] hover:border-emerald-500/20 hover:bg-black/[0.03] dark:bg-white/[0.03] text-muted-foreground hover:text-emerald-500 transition-all"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          )}

                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={
                                <button className="p-1.5 rounded-lg border border-black/5 dark:border-white/5 bg-black/[0.01] dark:bg-white/[0.01] hover:bg-black/[0.03] dark:bg-white/[0.03] text-muted-foreground hover:text-foreground transition-all">
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </button>
                              }
                            />
                            <DropdownMenuContent align="end" className="premium-glass border border-black/10 dark:border-white/10 rounded-xl">
                              <DropdownMenuItem onClick={() => handleOpenEdit(m)} className="text-xs hover:bg-black/5 dark:bg-white/5 rounded-lg text-foreground flex items-center gap-1.5">
                                <Edit2 className="h-3.5 w-3.5" /> Edit Details
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleDeleteMeeting(m.id, m.title)} className="text-xs hover:bg-red-500/10 rounded-lg text-red-500 flex items-center gap-1.5">
                                <Trash2 className="h-3.5 w-3.5" /> Delete Meeting
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Full-Width Footer Pagination Controls (Outside ScrollArea to remain stationary) */}
      {paginatedMeetings.length > 0 && (
        <div className="shrink-0 border-t border-black/10 dark:border-white/10 px-6 py-3.5 flex items-center justify-between gap-4 text-xs bg-black/[0.01] dark:bg-white/[0.01]">
          <span className="text-muted-foreground">
            Showing {Math.min(processedMeetings.length, (currentPage - 1) * 15 + 1)}-{Math.min(processedMeetings.length, currentPage * 15)} of {processedMeetings.length} meetings
          </span>

          <div className="flex items-center gap-1.5">
            <Button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0 rounded-lg border-black/10 dark:border-white/10 hover:bg-black/5 dark:bg-white/5"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            
            <span className="font-semibold text-muted-foreground/80 px-2">
              Page {currentPage} of {totalPages}
            </span>

            <Button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0 rounded-lg border-black/10 dark:border-white/10 hover:bg-black/5 dark:bg-white/5"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// Redesigned Meeting Detail Page Component
// ──────────────────────────────────────────────────────────────────────────────
interface DetailProps {
  meeting: MeetingRecord
  moms: GeneratedMOMRecord[]
  onBack: () => void
  onDelete: () => void
  onRename: () => void
  updateMeeting: (id: string, updates: Partial<MeetingRecord>) => void
  setMOMTranscript: (text: string, source: string) => void
  resetMOM: () => void
  goToMOMStep: (step: any) => void
  setView?: (view: any) => void
  defaultAttendees: Array<{ name: string; role: string }>
}

function MeetingDetailView({
  meeting, moms, onBack, onDelete, onRename, updateMeeting,
  setMOMTranscript, resetMOM, goToMOMStep, setView, defaultAttendees
}: DetailProps) {
  const [chatOpen, setChatOpen] = useState(false)
  const [transcriptSheetOpen, setTranscriptSheetOpen] = useState(false)
  const [summaryProse, setSummaryProse] = useState('')
  const [isSummarizing, setIsSummarizing] = useState(false)

  // Seed tasks from taskStore matching this meetingId
  const tasks = useTaskStore(s => s.tasks)
  const addTask = useTaskStore(s => s.addTask)
  const toggleTaskStatus = useTaskStore(s => s.toggleTaskStatus)

  // Filter tasks belonging to this meeting record
  const meetingTasks = useMemo(() => {
    return tasks.filter(t => t.meetingId === meeting.id)
  }, [tasks, meeting.id])

  // Locate pre-existing MOM generated for this session
  const relatedMOM = useMemo(() => {
    return findRelatedMOM(meeting, moms)
  }, [moms, meeting.id, meeting.title])

  // Retrieve initial summary text, fallback to parsing old summary structures
  const initialSummary = useMemo(() => {
    if (meeting.summaryText) return meeting.summaryText
    if (meeting.summary) {
      const parts = [
        meeting.summary.keyDiscussion?.join(' ') || '',
        meeting.summary.decisions?.length ? `Decisions reached: ${meeting.summary.decisions.join(', ')}.` : '',
        meeting.summary.blockers?.length ? `Blockers identified: ${meeting.summary.blockers.join(', ')}.` : '',
        meeting.summary.nextSteps?.length ? `Next steps: ${meeting.summary.nextSteps.join(', ')}.` : ''
      ].filter(Boolean)
      if (parts.length > 0) return parts.join('\n\n')
    }
    return 'No summary is generated for this session yet. Click "Regenerate" to generate a detailed summary using AI.'
  }, [meeting.summaryText, meeting.summary])

  useEffect(() => {
    setSummaryProse(initialSummary)
  }, [initialSummary])

  const isRawTranscript = useMemo(() => {
    if (!summaryProse) return false
    const lines = summaryProse.split('\n')
    const prefixedLines = lines.filter(line => /^[A-Z][a-zA-Z0-9\s_]+:\s/.test(line.trim()))
    return prefixedLines.length > 2
  }, [summaryProse])

  // Sync action items from Generated MOM to taskStore if taskStore has zero tasks for this meeting
  useEffect(() => {
    if (meetingTasks.length === 0 && relatedMOM && relatedMOM.mom.action_items?.length > 0) {
      relatedMOM.mom.action_items.forEach(item => {
        addTask({
          title: item.task,
          description: `Owner: ${item.owner || 'Unassigned'} | Priority: ${item.priority || 'Medium'} | Group: ${item.group || 'General'}`,
          dueDate: item.due_date || null,
          meetingId: meeting.id
        })
      })
    }
  }, [meetingTasks.length, relatedMOM, meeting.id, addTask])

  // LLM Regenerate Prose Summary
  const handleRegenerateSummary = async () => {
    if (!isLLMConfigured()) {
      toast.error('AI provider is not configured. Add your API key in Settings.')
      return
    }

    setIsSummarizing(true)
    setSummaryProse('')

    const transcriptTxt = meeting.transcriptText || formatTranscriptAsTxt(meeting.segments || [], meeting.startedAt ?? meeting.createdAt, defaultAttendees)
    const prompt = `You are an expert AI meeting analyst.
Please review the complete meeting transcript below and write a highly professional, cohesive prose summary of the meeting.

Structure your output into 2-3 well-constructed, descriptive paragraphs (NO headers, NO bullet points, NO lists, just plain paragraphs separated by empty lines).
Ensure your summary captures:
- The context, target objectives, and high-level discussion points.
- Core consensus, participant agreements, or notable viewpoints.
- Concrete decisions, decisions rationale, and upcoming trajectories.

Meeting Title: ${meeting.title}
Transcript Context:
${transcriptTxt}

Only output the summary paragraphs.`

    let accumulated = ''
    try {
      await streamLLM(prompt, { temperature: 0.3, maxOutputTokens: 2048 }, delta => {
        accumulated += delta
        setSummaryProse(accumulated)
      })
      updateMeeting(meeting.id, { summaryText: accumulated })
      toast.success('Summary regenerated and saved')
    } catch (err: any) {
      console.error('Prose summary regeneration failed:', err)
      toast.error(err.message || 'Failed to regenerate summary')
      setSummaryProse(initialSummary)
    } finally {
      setIsSummarizing(false)
    }
  }

  // Handle navigate to MOM workflow
  const handleGenerateMOMFlow = () => {
    resetMOM()
    const formatted = formatTranscriptAsTxt(meeting.segments || [], meeting.startedAt ?? meeting.createdAt, defaultAttendees)
    setMOMTranscript(formatted, meeting.title || 'Untitled Meeting')
    goToMOMStep('review')
    setView?.('mom')
    toast.info('Loaded session transcript into MOM workflow')
  }

  // Add custom action item form state
  const [isAddingItem, setIsAddingItem] = useState(false)
  const [newTaskText, setNewTaskText] = useState('')
  const [newTaskOwner, setNewTaskOwner] = useState('')
  const [newTaskPriority, setNewTaskPriority] = useState<'High' | 'Medium' | 'Low'>('Medium')

  const handleAddNewActionItem = () => {
    if (!newTaskText.trim()) return
    addTask({
      title: newTaskText.trim(),
      description: `Owner: ${newTaskOwner.trim() || 'Unassigned'} | Priority: ${newTaskPriority}`,
      dueDate: null,
      meetingId: meeting.id
    })
    setNewTaskText('')
    setNewTaskOwner('')
    setIsAddingItem(false)
    toast.success('Action item task added')
  }

  return (
    <div 
      className="page-shell flex h-full flex-col overflow-hidden bg-background"
      style={{ 
        backgroundImage: 'radial-gradient(rgba(255,255,255,0.03) 1px, transparent 1px)', 
        backgroundSize: '24px 24px' 
      }}
    >
      {/* Sticky top actions bar */}
      <header className="shrink-0 border-b border-black/10 dark:border-white/10 px-6 py-4 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-30 bg-background/80 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="p-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:bg-white/10 text-muted-foreground hover:text-foreground transition-all shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="panel-title text-base font-bold text-foreground/90 truncate max-w-sm md:max-w-md">{meeting.title || 'Untitled Meeting'}</h1>
            <p className="text-[10px] text-muted-foreground font-medium tracking-wide">
              {new Date(meeting.startedAt ?? meeting.createdAt).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
          </div>
        </div>

        {/* Action Group */}
        <div className="flex items-center gap-2">
          {/* View Transcript Side Sheet trigger */}
          <Button
            onClick={() => setTranscriptSheetOpen(true)}
            size="sm"
            variant="outline"
            className="rounded-xl border-black/10 dark:border-white/10 hover:bg-black/5 dark:bg-white/5 text-xs text-foreground/90 font-medium h-9"
          >
            <Eye className="h-3.5 w-3.5 mr-1.5 text-primary" />
            View Transcript
          </Button>

          {/* Ask AI Side Sheet trigger */}
          <Button
            onClick={() => setChatOpen(true)}
            size="sm"
            variant="outline"
            className="rounded-xl border-black/10 dark:border-white/10 hover:bg-black/5 dark:bg-white/5 text-xs text-foreground/90 font-medium h-9"
          >
            <MessageSquare className="h-3.5 w-3.5 mr-1.5 text-violet-400" />
            Ask AI
          </Button>

          {/* Download MOM */}
          <Button
            onClick={() => {
              if (relatedMOM) {
                exportMOMToPDF(relatedMOM.mom)
                toast.success('MOM PDF download started')
              } else {
                toast.error('No MOM generated for this session')
              }
            }}
            disabled={!relatedMOM}
            size="sm"
            variant="outline"
            className="rounded-xl border-black/10 dark:border-white/10 hover:bg-black/5 dark:bg-white/5 text-xs text-foreground/90 font-medium h-9"
          >
            <Download className="h-3.5 w-3.5 mr-1.5 text-emerald-500" />
            Download MOM
          </Button>

          {/* Generate MOM */}
          <Button
            onClick={handleGenerateMOMFlow}
            size="sm"
            className="rounded-xl bg-[linear-gradient(135deg,rgba(139,92,246,0.95),rgba(45,212,191,0.85))] font-medium text-white text-xs hover:scale-[1.02] hover:shadow-soft transition-all duration-200 h-9"
          >
            <Sparkles className="h-3.5 w-3.5 mr-1.5" />
            Generate MOM
          </Button>

          {/* Three dot actions dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button className="p-2 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:bg-white/10 text-muted-foreground hover:text-foreground transition-all">
                  <MoreVertical className="h-4 w-4" />
                </button>
              }
            />
            <DropdownMenuContent align="end" className="premium-glass border border-black/10 dark:border-white/10 rounded-xl">
              <DropdownMenuItem onClick={onRename} className="text-xs hover:bg-black/5 dark:bg-white/5 rounded-lg text-foreground flex items-center gap-1.5">
                <Edit2 className="h-3.5 w-3.5" /> Edit Title
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onDelete} className="text-xs hover:bg-red-500/10 rounded-lg text-red-500 flex items-center gap-1.5">
                <Trash2 className="h-3.5 w-3.5" /> Delete Meeting
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Main Document-Style Grid */}
      <div className="flex-1 min-h-0 relative">
        <div className="h-full w-full pl-8 py-6 pr-0 flex gap-0">
          
          {/* Left Column (100% full screen width document) */}
          <div className="flex flex-col h-full w-full pr-8">
            <ScrollArea className="flex-1 pr-4 min-h-0">
              <div className="space-y-10 pb-16">
                
                {/* Prose Summary Section with background tint and bottom border */}
                <div className="flex flex-col relative bg-black/[0.03] dark:bg-white/[0.03] border-b border-black/20 dark:border-white/20 p-6 rounded-none">
                  <div className="flex items-center justify-between mb-6">
                    <h3 className="text-xs font-bold tracking-widest text-foreground/95 flex items-center gap-3 uppercase pl-3 border-l-[3px] border-primary">
                      MEETING SUMMARY
                    </h3>
                    <button
                      onClick={handleRegenerateSummary}
                      disabled={isSummarizing}
                      title="Regenerate Prose Summary from Transcript"
                      className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:bg-white/10 text-muted-foreground hover:text-foreground transition-all disabled:opacity-50"
                    >
                      <RotateCw className={`h-3.5 w-3.5 ${isSummarizing ? 'animate-spin text-primary' : ''}`} />
                    </button>
                  </div>

                  {/* Prose summary rendering - full width, with auto-detection empty state */}
                  {(!summaryProse || isRawTranscript || summaryProse.startsWith('No summary is generated')) ? (
                    <div className="flex flex-col items-center justify-center py-10 px-4 text-center bg-black/[0.01] dark:bg-white/[0.01] border border-black/5 dark:border-white/5 rounded-xl my-4">
                      <AlertTriangle className="h-8 w-8 text-amber-500/80 mb-3" />
                      <h4 className="text-xs font-bold uppercase tracking-wider text-foreground/90">Summary not generated yet</h4>
                      <p className="text-xs text-muted-foreground mt-2 max-w-sm leading-relaxed">
                        This session currently contains only raw dialogue records. Click the button below to generate a premium cohesive prose summary using AI.
                      </p>
                      <Button
                        onClick={handleRegenerateSummary}
                        disabled={isSummarizing}
                        size="sm"
                        className="mt-4 rounded-xl bg-primary hover:scale-[1.02] text-white text-xs px-4 h-9 font-medium"
                      >
                        {isSummarizing ? (
                          <>
                            <RotateCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                            Analyzing Transcript...
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                            Generate Prose Summary
                          </>
                        )}
                      </Button>
                    </div>
                  ) : (
                    <div className="text-[15px] leading-8 text-foreground/85 whitespace-pre-wrap font-medium space-y-5">
                      {summaryProse.split('\n\n').map((para, i) => (
                        <p key={i} className="leading-relaxed">{para}</p>
                      ))}
                    </div>
                  )}

                  {/* Metadata strip footer - subtle top border separator and pills */}
                  <div className="flex flex-wrap items-center gap-6 mt-6 pt-4 border-t border-black/15 dark:border-white/15 text-muted-foreground">
                    <div className="flex items-center gap-2 text-xs font-semibold bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-full px-3 py-1.5">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground/80" />
                      <span>{Math.round(meeting.durationSeconds / 60) || 1} min duration</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-semibold bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-full px-3 py-1.5">
                      <Users className="h-3.5 w-3.5 text-muted-foreground/80" />
                      <span>{meeting.speakers?.length || 0} Speakers</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-semibold bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5 rounded-full px-3 py-1.5">
                      <Play className="h-3.5 w-3.5 text-muted-foreground/80" />
                      <span>{meeting.segments?.length || 0} Dialogue Segments</span>
                    </div>
                  </div>
                </div>

                {/* Simple Divider Separator */}
                <hr className="border-black/5 dark:border-white/5 my-8" />

            {/* Action Items Checklist Section */}
            <div className="flex flex-col relative px-6">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xs font-bold tracking-widest text-foreground/95 flex items-center gap-3 uppercase pl-3 border-l-[3px] border-primary">
                  ACTION ITEMS CHECKLIST
                </h3>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="w-[60px] h-1.5 bg-black/10 dark:bg-white/10 rounded-full overflow-hidden shrink-0">
                    <div 
                      className="h-full bg-primary transition-all duration-300"
                      style={{ 
                        width: `${meetingTasks.length > 0 ? Math.round((meetingTasks.filter(t => t.status === 'completed').length / meetingTasks.length) * 100) : 0}%` 
                      }}
                    />
                  </div>
                  <span className="text-[10px] text-muted-foreground/80 font-bold uppercase tracking-wider">
                    {meetingTasks.filter(t => t.status === 'completed').length}/{meetingTasks.length} COMPLETED
                  </span>
                </div>
              </div>

              {/* Action items listing - bordered grid table */}
              {meetingTasks.length === 0 ? (
                <div className="text-center py-10 text-xs text-muted-foreground border border-black/10 dark:border-white/10 bg-black/[0.01] dark:bg-white/[0.01]">
                  No action items mapped for this session yet. Generate MOM or use the form below to add.
                </div>
              ) : (
                <div className="w-full overflow-x-auto border border-black/10 dark:border-white/10 bg-black/[0.01] dark:bg-white/[0.01]">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-black/[0.03] dark:bg-white/[0.03] text-[10px] font-extrabold uppercase tracking-widest text-muted-foreground/75 border-b border-white/30">
                        <th className="px-4 py-3 border-r border-l border-black/10 dark:border-white/10 w-[70%]">Task Description</th>
                        <th className="px-4 py-3 border-r border-black/10 dark:border-white/10">Assignee</th>
                        <th className="px-4 py-3 border-r border-black/10 dark:border-white/10 text-right">Priority</th>
                      </tr>
                    </thead>
                    <tbody>
                      {meetingTasks.map(task => {
                        const isComplete = task.status === 'completed'
                        const ownerMatch = task.description?.match(/Owner:\s*([^|]+)/)
                        const priorityMatch = task.description?.match(/Priority:\s*([^\s|]+)/)
                        const owner = ownerMatch ? ownerMatch[1].trim() : 'Unassigned'
                        const priority = priorityMatch ? priorityMatch[1].trim() : 'Medium'

                        return (
                          <tr key={task.id} className="hover:bg-black/[0.02] dark:bg-white/[0.02] transition-colors duration-150 group">
                            <td className="px-4 py-3 border-b border-r border-l border-black/10 dark:border-white/10">
                              <div className="flex items-center gap-3">
                                <button
                                  onClick={() => toggleTaskStatus(task.id)}
                                  className={`h-5 w-5 rounded-md border flex items-center justify-center transition-all shrink-0 ${
                                    isComplete
                                      ? 'bg-primary border-primary text-white shadow-sm'
                                      : 'border-white/30 bg-black/5 dark:bg-white/5 hover:border-primary/50'
                                  }`}
                                >
                                  {isComplete && <Check className="h-3 w-3" />}
                                </button>
                                <span className={`text-[13px] font-medium text-foreground/90 truncate max-w-sm md:max-w-md ${isComplete ? 'line-through text-muted-foreground/80' : ''}`}>
                                  {task.title}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 border-b border-r border-black/10 dark:border-white/10 text-xs font-semibold text-muted-foreground/70">
                              {owner}
                            </td>
                            <td className={`px-4 py-3 border-b border-r border-black/10 dark:border-white/10 text-right transition-colors duration-150 ${
                              priority === 'High' ? 'group-hover:bg-red-500/[0.02]' :
                              priority === 'Medium' ? 'group-hover:bg-amber-500/[0.02]' :
                              'group-hover:bg-black/[0.02] dark:bg-white/[0.02]'
                            }`}>
                              <Badge variant="outline" className={`rounded-md text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 border ${
                                priority === 'High' ? 'border-red-500/20 bg-red-500/10 text-red-500' :
                                priority === 'Medium' ? 'border-amber-500/20 bg-amber-500/10 text-amber-500' :
                                'border-black/10 dark:border-white/10 text-muted-foreground'
                              }`}>
                                {priority}
                              </Badge>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Add Action Item Form / Button at very bottom, centered */}
              <div className="mt-6 flex justify-center">
                {isAddingItem ? (
                  <div className="w-full bg-black/[0.01] dark:bg-white/[0.01] border border-black/5 dark:border-white/5 rounded-2xl p-4 space-y-3 shadow-soft motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200 text-left">
                    <input
                      type="text"
                      value={newTaskText}
                      onChange={e => setNewTaskText(e.target.value)}
                      placeholder="Specify the follow-up task description..."
                      className="w-full px-3 py-1.5 text-xs rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 placeholder-muted-foreground/50 text-foreground focus:outline-none focus:border-primary/45"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newTaskOwner}
                          onChange={e => setNewTaskOwner(e.target.value)}
                          placeholder="Assignee (e.g. Sanket)"
                          className="px-3 py-1.5 text-xs rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 placeholder-muted-foreground/50 text-foreground focus:outline-none focus:border-primary/45 w-32"
                        />
                        <PremiumSelect
                          value={newTaskPriority}
                          onChange={e => setNewTaskPriority(e.target.value as any)}
                          size="sm"
                          className="w-[130px]"
                        >
                          <option value="High">High Priority</option>
                          <option value="Medium">Medium Priority</option>
                          <option value="Low">Low Priority</option>
                        </PremiumSelect>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          onClick={() => setIsAddingItem(false)}
                          size="sm"
                          variant="ghost"
                          className="text-xs h-8 text-muted-foreground rounded-lg"
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={handleAddNewActionItem}
                          disabled={!newTaskText.trim()}
                          size="sm"
                          className="text-xs h-8 rounded-lg bg-primary hover:scale-[1.02] text-white"
                        >
                          Add Action
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setIsAddingItem(true)}
                    className="w-full flex items-center justify-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground transition-all duration-150 py-3.5 px-4 rounded-xl border border-dashed border-black/20 dark:border-white/20 hover:border-solid hover:border-white/40 bg-black/[0.01] dark:bg-white/[0.01] hover:bg-black/[0.02] dark:bg-white/[0.02] focus:outline-none"
                  >
                    <Plus className="h-4 w-4 text-primary" />
                    Add Custom Action Item
                  </button>
                )}
              </div>
            </div>

              </div>
            </ScrollArea>
          </div>

          {/* Floating toggle bubble for Chat Panel */}
          {!chatOpen && (
            <button
              onClick={() => setChatOpen(true)}
              className="fixed bottom-8 right-8 z-40 h-12 w-12 rounded-full border border-primary/30 bg-[linear-gradient(180deg,rgba(139,92,246,0.96),rgba(124,58,237,0.9))] text-white shadow-[0_8px_24px_rgba(139,92,246,0.35)] hover:scale-105 hover:shadow-soft flex items-center justify-center transition-all motion-safe:animate-float-gentle"
            >
              <MessageSquare className="h-5 w-5 animate-pulse" />
            </button>
          )}

        </div>
      </div>

      {/* Transcript Side Sheet */}
      <Sheet open={transcriptSheetOpen} onOpenChange={setTranscriptSheetOpen}>
        <SheetContent side="right" className="w-[85vw] sm:max-w-xl p-0 h-full flex flex-col">
          <SheetHeader className="px-6 py-4 border-b border-black/5 dark:border-white/5 shrink-0">
            <SheetTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              Transcript Overview
              <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-[9px] font-bold bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 text-muted-foreground uppercase">
                {new Set((meeting.segments || []).map(s => s.speakerName)).size} speakers
              </Badge>
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Dialogues audit log of meeting segments and annotations
            </SheetDescription>
          </SheetHeader>

          {/* Dialog bubble list (ScrollArea container) */}
          <ScrollArea className="flex-1 min-h-0">
            <div className="space-y-6 p-6">
              {(meeting.segments || []).length === 0 ? (
                <div className="text-center text-muted-foreground text-xs py-20">
                  No transcription dialogue recorded.
                </div>
              ) : (
                (meeting.segments || []).map((seg, idx) => {
                  const hasMeta = seg.lowConfidence || seg.isRepaired || seg.isManuallyEdited
                  return (
                    <div key={seg.id || idx} className="flex items-start gap-3.5">
                      {/* Avatar */}
                      <div
                        className="flex h-7 w-7 items-center justify-center rounded-xl border border-black/10 dark:border-white/10 text-[10px] font-bold text-white shadow-soft shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${seg.speakerColor || '#3b82f6'}, color-mix(in srgb, ${seg.speakerColor || '#3b82f6'} 64%, black))`
                        }}
                      >
                        {(seg.speakerName || 'S').slice(0, 1).toUpperCase()}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col gap-1">
                        <div className="flex items-center gap-2 px-1">
                          <span className="text-xs font-bold text-foreground/90" style={{ color: seg.speakerColor || '#3b82f6' }}>
                            {seg.speakerName}
                          </span>
                          <span className="text-[9px] font-mono tracking-wider text-muted-foreground/80">
                            {new Date(seg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>

                        {/* Speech Bubble */}
                        <div className="surface-panel rounded-2xl rounded-tl-none p-3 border border-black/5 dark:border-white/5 bg-black/[0.01] dark:bg-white/[0.01]">
                          <p className="text-xs leading-relaxed text-foreground/85">
                            {seg.text}
                          </p>
                          {hasMeta && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-2">
                              {seg.lowConfidence && (
                                <Badge variant="outline" className="rounded-full text-[8px] font-bold uppercase tracking-wider border-amber-500/20 bg-amber-500/10 text-amber-500 inline-flex items-center gap-1">
                                  <AlertTriangle className="h-2 w-2" /> Low Confidence
                                </Badge>
                              )}
                              {seg.isRepaired && (
                                <Badge variant="outline" className="rounded-full text-[8px] font-bold uppercase tracking-wider border-emerald-500/20 bg-emerald-500/10 text-emerald-500 inline-flex items-center gap-1">
                                  <CheckCircle2 className="h-2 w-2" /> AI Corrected
                                </Badge>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>

      {/* Ask AI Side Sheet */}
      <Sheet open={chatOpen} onOpenChange={setChatOpen}>
        <SheetContent side="right" className="w-[85vw] sm:max-w-xl p-0 h-full flex flex-col premium-glass border-l border-black/10 dark:border-white/10">
          <SheetHeader className="px-6 py-4 border-b border-black/5 dark:border-white/5 shrink-0">
            <SheetTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              Ask AI Analyst
              <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-[9px] font-bold bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 text-muted-foreground uppercase">
                RAG Engine Active
              </Badge>
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Query insights, takeaways, or custom prompts from the meeting transcript
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 min-h-0 relative px-6 pb-6">
            <AIChatPanel
              meeting={meeting}
              transcriptText={meeting.transcriptText || formatTranscriptAsTxt(meeting.segments || [], meeting.startedAt ?? meeting.createdAt, defaultAttendees)}
              onClose={() => setChatOpen(false)}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// Detail AI Chat Panel Helper Component
// ──────────────────────────────────────────────────────────────────────────────
// AIChatPanel with live voice support is imported and reused directly from MeetingsPage.tsx
