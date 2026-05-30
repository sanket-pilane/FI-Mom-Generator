import { useEffect, useMemo, useState, useRef } from 'react'
import { 
  ArrowLeft, Cloud, CloudOff, FileText, LayoutGrid, List, RefreshCw, Trash2, 
  Download, Eye, Check, CheckSquare, Calendar, Clock, User, Users, 
  Hourglass, Video, Share2, ChevronRight, ChevronDown, Square, Sparkles, Loader2, Copy 
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { streamLLM } from '../utils/llmClient'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { EmptyState } from '../components/ui/EmptyState'
import { CalendarView, type CalendarItem } from '../components/CalendarView'
import { useMOMArchiveStore, type GeneratedMOMRecord } from '../store/momArchiveStore'
import { fetchCloudMOMs, isCloudMOMsConfigured } from '../utils/cloudMoms'
import { formatMOMAsText } from '../utils/momFormatter'
import { exportMOMToPDF } from '../utils/momExport'

interface GeneratedMOMsPageProps {
  onNavigateToTranscript?: () => void
  onNavigateToTasks?: () => void
}

export default function GeneratedMOMsPage({ onNavigateToTranscript, onNavigateToTasks }: GeneratedMOMsPageProps = {}) {
  const moms = useMOMArchiveStore(s => s.moms)
  const deleteGeneratedMOM = useMOMArchiveStore(s => s.deleteGeneratedMOM)
  const upsertGeneratedMOMs = useMOMArchiveStore(s => s.upsertGeneratedMOMs)
  const selectedId = useMOMArchiveStore(s => s.selectedMomId)
  const setSelectedId = useMOMArchiveStore(s => s.setSelectedMomId)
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
    <div className="page-shell flex h-full min-h-0 flex-col w-full min-w-0">
      <div className="glass flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/50 px-6 py-5">
        <div>
          <h1 className="panel-title text-2xl font-bold text-foreground/90">MOMs</h1>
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
          {onNavigateToTasks && (
            <Button variant="outline" onClick={onNavigateToTasks}>
              <CheckSquare className="h-4 w-4" />
              Tasks
            </Button>
          )}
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
        <div className="flex-1 overflow-y-auto min-h-0 w-full min-w-0 bg-background/5 border-t border-black/10 dark:border-white/10 p-0">
          {moms.length === 0 ? (
            <div className="py-12 px-6">
              <EmptyState
                icon={FileText}
                title="No MOMs yet"
                description="Generate a MOM from the MOM page by starting a meeting capture session, answering gap questions, and completing the review."
                actionLabel="Start Capturing"
                onAction={onNavigateToTranscript}
              />
            </div>
          ) : (
            <div className="w-full overflow-x-auto border-b border-black/10 dark:border-white/10">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead>
                  <tr className="bg-black/[0.02] dark:bg-white/[0.02] text-[10px] font-bold uppercase tracking-wider text-muted-foreground/75">
                    <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">MOM Report Name</th>
                    <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 w-[200px] whitespace-nowrap min-w-[200px]">Generated Date</th>
                    <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-center w-[120px]">Actions Count</th>
                    <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-center w-[120px]">Decisions Count</th>
                    <th className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-center w-[140px]">Sync Status</th>
                    <th className="px-6 py-4 border-b border-black/10 dark:border-white/10 text-right w-[180px]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {moms.map(record => {
                    const actionCount = getActionItemCount(record)
                    const decisionCount = record.mom.decisions?.length ?? 0
                    
                    return (
                      <tr key={record.id} className="hover:bg-black/[0.01] dark:hover:bg-white/[0.01] transition-colors group">
                        {/* Report Name */}
                        <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10">
                          <button
                            onClick={() => setSelectedId(record.id)}
                            className="text-left font-semibold text-xs text-foreground/90 group-hover:text-primary transition-colors focus:outline-none truncate max-w-[280px] block"
                            title={record.title || 'Untitled MOM'}
                          >
                            {record.title || 'Untitled MOM'}
                          </button>
                        </td>

                        {/* Generated Date */}
                        <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 font-mono text-[11px] text-muted-foreground/90 whitespace-nowrap min-w-[200px]">
                          {new Date(record.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric', month: 'short', year: 'numeric',
                            hour: '2-digit', minute: '2-digit', hour12: true
                          })}
                        </td>

                        {/* Actions Count */}
                        <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-center">
                          <Badge variant="secondary" className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5 text-muted-foreground">
                            {actionCount} items
                          </Badge>
                        </td>

                        {/* Decisions Count */}
                        <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-center">
                          <Badge variant="secondary" className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5 text-muted-foreground">
                            {decisionCount} items
                          </Badge>
                        </td>

                        {/* Sync Status */}
                        <td className="px-6 py-4 border-b border-r border-black/10 dark:border-white/10 text-center">
                          <CloudStatus record={record} />
                        </td>

                        {/* Action buttons */}
                        <td className="px-6 py-4 border-b border-black/10 dark:border-white/10 text-right w-[180px]">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              onClick={() => setSelectedId(record.id)}
                              title="View details"
                              className="p-1.5 h-7 w-7 rounded-lg border border-black/5 dark:border-white/5 hover:border-primary/20 text-muted-foreground hover:text-foreground"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            
                            <Button
                              variant="ghost"
                              onClick={() => {
                                exportMOMToPDF(record.mom)
                                toast.success('MOM PDF download started')
                              }}
                              title="Download PDF"
                              className="p-1.5 h-7 w-7 rounded-lg border border-black/5 dark:border-white/5 hover:border-emerald-500/20 text-emerald-500 hover:text-[#10B981]"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                            
                            <Button
                              variant="ghost"
                              onClick={() => {
                                navigator.clipboard.writeText(formatMOMAsText(record.mom))
                                toast.success('Copied MOM text to clipboard')
                              }}
                              title="Copy to clipboard"
                              className="p-1.5 h-7 w-7 rounded-lg border border-black/5 dark:border-white/5 hover:border-primary/20 text-muted-foreground hover:text-[#6C63FF]"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </Button>
                            
                            <Button
                              variant="ghost"
                              onClick={() => {
                                if (confirm(`Are you sure you want to delete the MOM "${record.title}"?`)) {
                                  deleteGeneratedMOM(record.id)
                                  toast.success('MOM report deleted successfully')
                                }
                              }}
                              title="Delete MOM"
                              className="p-1.5 h-7 w-7 rounded-lg border border-black/5 dark:border-white/5 hover:border-red-500/20 text-red-500 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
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
  const mom = record.mom
  const meta = mom.metadata || {}

  const [activeSection, setActiveSection] = useState('meeting-info')
  const [expandedDiscussions, setExpandedDiscussions] = useState<Record<number, boolean>>({})
  const [completedActions, setCompletedActions] = useState<Record<number, boolean>>({})
  const [exporting, setExporting] = useState(false)
  const [exported, setExported] = useState(false)
  const [copied, setCopied] = useState(false)
  
  // Scoped Copilot Drawer State
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [chatMessages, setChatMessages] = useState<Array<{role: 'user' | 'ai'; text: string}>>([
    { role: 'ai', text: `Hi! I'm your meeting-scoped AI Copilot. Ask me anything about "${record.title}". I have the full minutes and details ready.` }
  ])
  const [inputVal, setInputVal] = useState('')
  const [drawerLoading, setDrawerLoading] = useState(false)
  const [hoverFab, setHoverFab] = useState(false)
  
  const chatEndRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const showSummary = !!mom.executive_summary
  const showDiscussions = !!(mom.key_discussions && mom.key_discussions.length > 0)
  const showActionItems = !!(mom.action_items && mom.action_items.length > 0)
  const showDecisions = !!(mom.decisions && mom.decisions.length > 0)
  const showRisks = !!(mom.risks_and_concerns && mom.risks_and_concerns.length > 0)

  const outlineItems = useMemo(() => [
    { id: 'meeting-info', label: 'Meeting Info', show: true },
    { id: 'executive-summary', label: 'Executive Summary', show: showSummary },
    { id: 'key-discussions', label: 'Key Discussions', show: showDiscussions },
    { id: 'action-items', label: 'Action Items', show: showActionItems },
    { id: 'decisions', label: 'Decisions', show: showDecisions },
    { id: 'risks-and-concerns', label: 'Risks & Concerns', show: showRisks }
  ].filter(item => item.show), [showSummary, showDiscussions, showActionItems, showDecisions, showRisks])

  useEffect(() => {
    const handleScroll = () => {
      const container = scrollRef.current
      if (!container) return

      let currentActive = outlineItems[0]?.id || 'meeting-info'
      let minDistance = Infinity

      for (const item of outlineItems) {
        const el = document.getElementById(item.id)
        if (el) {
          const rect = el.getBoundingClientRect()
          const distance = Math.abs(rect.top - 140)
          if (distance < minDistance) {
            minDistance = distance
            currentActive = item.id
          }
        }
      }
      setActiveSection(currentActive)
    }

    const container = scrollRef.current
    if (container) {
      container.addEventListener('scroll', handleScroll)
      handleScroll()
    }
    return () => {
      if (container) {
        container.removeEventListener('scroll', handleScroll)
      }
    }
  }, [outlineItems])

  useEffect(() => {
    if (isDrawerOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [chatMessages, isDrawerOpen])

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id)
    const container = scrollRef.current
    if (el && container) {
      const containerRect = container.getBoundingClientRect()
      const elRect = el.getBoundingClientRect()
      const scrollTarget = container.scrollTop + (elRect.top - containerRect.top) - 16
      container.scrollTo({ top: scrollTarget, behavior: 'smooth' })
      setActiveSection(id)
    }
  }

  const toggleDiscussion = (index: number) => {
    setExpandedDiscussions(prev => ({
      ...prev,
      [index]: !prev[index]
    }))
  }

  const handleExport = async () => {
    setExporting(true)
    await new Promise(resolve => setTimeout(resolve, 1000))
    exportMOMToPDF(mom)
    setExporting(false)
    setExported(true)
    toast.success('MOM PDF download started')
    setTimeout(() => setExported(false), 2000)
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(formatMOMAsText(mom))
    setCopied(true)
    toast.success('MOM report copied to clipboard')
    setTimeout(() => setCopied(false), 2000)
  }

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href)
    toast.success('Share link copied to clipboard')
  }

  const handleSendMessage = async () => {
    if (!inputVal.trim() || drawerLoading) return
    const userMsg = inputVal.trim()
    setInputVal('')
    setChatMessages(prev => [...prev, { role: 'user', text: userMsg }])
    setDrawerLoading(true)

    setChatMessages(prev => [...prev, { role: 'ai', text: '' }])

    const momContextText = formatMOMAsText(mom)
    const systemPrompt = `You are the FI Copilot assistant scoped to this meeting: "${record.title}".
Answer the user's questions strictly based on the MOM details provided below.
If the information is not in the MOM, state clearly that it wasn't recorded in the meeting. Do not make up answers.

=== MINUTES OF MEETING CONTENT ===
${momContextText}`

    try {
      let accumulated = ''
      await streamLLM(userMsg, {
        temperature: 0.2,
        maxOutputTokens: 800,
        systemInstruction: systemPrompt
      }, (delta) => {
        accumulated += delta
        setChatMessages(prev => {
          const updated = [...prev]
          if (updated.length > 0) {
            updated[updated.length - 1] = { role: 'ai', text: accumulated }
          }
          return updated
        })
      })
    } catch (err) {
      toast.error('AI chat failed.')
      setChatMessages(prev => {
        const updated = [...prev]
        if (updated.length > 0) {
          updated[updated.length - 1] = { role: 'ai', text: `Error: Could not connect to AI. Please check your settings.` }
        }
        return updated
      })
    } finally {
      setDrawerLoading(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSendMessage()
    }
  }

  return (
    <div className="page-shell flex h-full min-h-0 flex-col bg-[#F8F9FC] dark:bg-[#0D0F1A] text-slate-800 dark:text-slate-350 select-none">
      <style>{`
        @keyframes summaryShimmer {
          0%, 100% { opacity: 0.8; box-shadow: 0 0 4px rgba(139, 92, 246, 0.4); }
          50% { opacity: 1; box-shadow: 0 0 12px rgba(139, 92, 246, 0.8); }
        }
        .ai-summary-badge {
          animation: summaryShimmer 4s infinite ease-in-out;
        }
        
        .sidebar-indicator {
          transition: transform 0.15s ease-out, height 0.15s ease-out;
        }

        .outline-link {
          transition: color 0.15s ease;
        }
      `}</style>

      {/* ── Top Header ── */}
      <div className="glass flex shrink-0 items-center justify-between border-b border-slate-200/50 dark:border-white/5 px-6 py-5">
        <div className="flex items-center gap-3 min-w-0 pr-4">
          <Button variant="ghost" size="icon" onClick={onBack} title="Back to MOMs" className="shadow-hover-lift h-9 w-9 shrink-0">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-[1.6rem] font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate leading-snug">
              {record.title}
            </h1>
            
            {/* Metadata chip row */}
            <div className="flex flex-wrap items-center gap-2 mt-2">
              {meta.date && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.03] border border-slate-200/30 dark:border-white/[0.03] text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <Calendar className="h-3 w-3" />
                  {meta.date}
                </div>
              )}
              {meta.date_time && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.03] border border-slate-200/30 dark:border-white/[0.03] text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <Clock className="h-3 w-3" />
                  {meta.date_time}
                </div>
              )}
              {meta.meeting_type && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.03] border border-slate-200/30 dark:border-white/[0.03] text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <FileText className="h-3 w-3" />
                  {meta.meeting_type}
                </div>
              )}
              {meta.attendees && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.03] border border-slate-200/30 dark:border-white/[0.03] text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <Users className="h-3 w-3" />
                  {meta.attendees.length} Attendees
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={handleExport} 
            disabled={exporting}
            className="h-8 text-xs gap-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
            ) : exported ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {exporting ? 'Exporting...' : exported ? 'Exported' : 'Export PDF'}
          </Button>

          <Button 
            variant="ghost" 
            size="sm" 
            onClick={handleCopy} 
            disabled={copied}
            className="h-8 text-xs gap-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copy
          </Button>

          <Button 
            variant="ghost" 
            size="sm" 
            onClick={handleShare}
            className="h-8 text-xs gap-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share
          </Button>
        </div>
      </div>

      {/* ── Main Workspace split ── */}
      <div className="flex-1 flex min-h-0 relative">
        
        {/* Sticky Left outline Sidebar */}
        <div className="w-[240px] shrink-0 sticky top-0 hidden md:flex flex-col border-r border-slate-200/50 dark:border-white/5 bg-[#F8F9FC]/75 dark:bg-[#0D0F1A]/75 backdrop-blur-md p-6 h-full min-h-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-4">MOM Outline</span>
          <div className="flex flex-col gap-1 relative">
            {outlineItems.map(item => {
              const isActive = activeSection === item.id
              return (
                <button
                  key={item.id}
                  onClick={() => scrollToSection(item.id)}
                  className={`flex items-center gap-3 py-2 text-left text-xs font-semibold rounded-lg px-2 transition-all duration-200 outline-link ${
                    isActive 
                      ? 'text-[#8B5CF6] bg-[#8B5CF6]/5 dark:bg-[#8B5CF6]/[0.02]' 
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <div className={`h-1.5 w-1.5 rounded-full transition-colors duration-200 shrink-0 ${
                    isActive ? 'bg-[#8B5CF6]' : 'bg-slate-300 dark:bg-slate-700'
                  }`} />
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Scrollable Document Content area */}
        <div 
          ref={scrollRef}
          className="flex-1 overflow-y-auto min-h-0 px-6 sm:px-10 py-8 select-text"
        >
          <div className="max-w-3xl mx-auto flex flex-col gap-9 pb-16">
            
            {/* Slide up fade-in transition containers */}
            {/* 1. Meeting Info block */}
            <motion.div 
              id="meeting-info" 
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="scroll-mt-6"
            >
              <div className="flex items-center gap-2 mb-4">
                <div className="h-3.5 w-1 bg-[#8B5CF6] rounded-full" />
                <h2 className="text-[1.1rem] font-bold text-slate-900 dark:text-slate-100 font-sans-humanist">Meeting Information</h2>
              </div>
              
              <div className="bg-white dark:bg-[#151728] rounded-2xl p-6 border border-slate-200/60 dark:border-white/5 shadow-sm flex flex-col gap-6">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-6">
                  {/* Date */}
                  <div className="flex items-start gap-2.5">
                    <Calendar className="h-4.5 w-4.5 text-[#8B5CF6] mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block tracking-wider">Date</span>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">{meta.date || '–'}</span>
                    </div>
                  </div>

                  {/* Time */}
                  <div className="flex items-start gap-2.5">
                    <Clock className="h-4.5 w-4.5 text-[#8B5CF6] mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block tracking-wider">Time</span>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">{meta.date_time || '–'}</span>
                    </div>
                  </div>

                  {/* Mode */}
                  <div className="flex items-start gap-2.5">
                    <Video className="h-4.5 w-4.5 text-[#8B5CF6] mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block tracking-wider">Mode</span>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block capitalize">{meta.mode || 'Online'}</span>
                    </div>
                  </div>

                  {/* Type */}
                  <div className="flex items-start gap-2.5">
                    <FileText className="h-4.5 w-4.5 text-[#8B5CF6] mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block tracking-wider">Type</span>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">{meta.meeting_type || 'General'}</span>
                    </div>
                  </div>

                  {/* Facilitator */}
                  <div className="flex items-start gap-2.5">
                    <User className="h-4.5 w-4.5 text-[#8B5CF6] mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block tracking-wider">Facilitator</span>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">{meta.facilitator || '–'}</span>
                    </div>
                  </div>

                  {/* Duration */}
                  <div className="flex items-start gap-2.5">
                    <Hourglass className="h-4.5 w-4.5 text-[#8B5CF6] mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block tracking-wider">Duration</span>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">{meta.duration || '–'}</span>
                    </div>
                  </div>
                </div>

                {/* Attendees list */}
                {meta.attendees && meta.attendees.length > 0 && (
                  <div className="border-t border-slate-100 dark:border-white/[0.04] pt-5">
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block tracking-wider mb-3">Attendees ({meta.attendees.length})</span>
                    <div className="flex flex-wrap gap-2.5">
                      {meta.attendees.map((attendee: any, i: number) => {
                        const initials = attendee.name
                          ? attendee.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()
                          : '?'
                        const isHost = attendee.role && attendee.role.toLowerCase().includes('host')
                        return (
                          <div 
                            key={i} 
                            className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/50 dark:border-white/5 text-xs font-medium"
                          >
                            <div className="h-5 w-5 rounded-full bg-[#8B5CF6]/10 text-[#8B5CF6] dark:text-purple-300 flex items-center justify-center text-[10px] font-bold">
                              {initials}
                            </div>
                            <span className="text-slate-700 dark:text-slate-300 font-medium">{attendee.name}</span>
                            {attendee.role && (
                              <span className={`text-[9px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider ${
                                isHost 
                                  ? 'bg-[#8B5CF6]/10 text-[#8B5CF6] dark:text-purple-300' 
                                  : 'bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400'
                              }`}>
                                {attendee.role}
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>

            {/* 2. Executive Summary Callout */}
            {showSummary && (
              <motion.div 
                id="executive-summary" 
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.08 }}
                className="scroll-mt-6"
              >
                <div className="flex items-center gap-2 mb-4">
                  <div className="h-3.5 w-1 bg-[#8B5CF6] rounded-full" />
                  <h2 className="text-[1.1rem] font-bold text-slate-900 dark:text-slate-100 font-sans-humanist">Executive Summary</h2>
                </div>
                <div className="bg-[#8B5CF6]/[0.04] dark:bg-[#8B5CF6]/[0.02] border-l-[3px] border-[#8B5CF6] rounded-r-2xl p-6 shadow-sm relative overflow-hidden">
                  <div className="absolute top-3 right-4 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#8B5CF6]/10 text-[#8B5CF6] dark:text-purple-300 font-bold text-[9px] tracking-wider uppercase ai-summary-badge">
                    <Sparkles className="h-3 w-3" />
                    AI Summary
                  </div>
                  <p className="italic text-base leading-relaxed text-slate-700 dark:text-slate-300 font-serif pt-2 pr-16">
                    "{mom.executive_summary}"
                  </p>
                </div>
              </motion.div>
            )}

            {/* 3. Key Discussions Accordion */}
            {showDiscussions && (
              <motion.div 
                id="key-discussions" 
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.16 }}
                className="scroll-mt-6"
              >
                <div className="flex items-center gap-2 mb-4">
                  <div className="h-3.5 w-1 bg-[#8B5CF6] rounded-full" />
                  <h2 className="text-[1.1rem] font-bold text-slate-900 dark:text-slate-100 font-sans-humanist">Key Discussions</h2>
                </div>
                <div className="flex flex-col gap-3">
                  {mom.key_discussions.map((item: any, i: number) => {
                    const isExpanded = !!expandedDiscussions[i]
                    return (
                      <div 
                        key={i}
                        className="bg-white dark:bg-[#151728] rounded-xl border border-slate-200/60 dark:border-white/5 overflow-hidden transition-all duration-300 shadow-sm"
                      >
                        {/* Accordion Trigger */}
                        <button
                          onClick={() => toggleDiscussion(i)}
                          className="w-full flex items-center justify-between p-4 text-left transition-colors hover:bg-slate-50/50 dark:hover:bg-white/[0.01]"
                        >
                          <div className="flex items-center gap-3 min-w-0 pr-4">
                            <div className="h-2 w-2 rounded-full bg-[#00D4AA] shrink-0" />
                            <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                              {item.topic}
                            </span>
                            {item.outcome && (
                              <span className="hidden sm:inline-block px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded-full bg-teal-500/10 text-teal-600 dark:text-teal-400">
                                Outcome Resolved
                              </span>
                            )}
                          </div>
                          <div className="text-slate-400 shrink-0">
                            {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </div>
                        </button>

                        {/* Accordion Content */}
                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.25, ease: 'easeInOut' }}
                              className="overflow-hidden"
                            >
                              <div className="p-4 pt-0 text-[13px] text-slate-650 dark:text-slate-400 leading-relaxed border-t border-slate-100 dark:border-white/[0.03] mt-0 bg-slate-50/[0.2] dark:bg-white/[0.005]">
                                <p className="mt-3 whitespace-pre-wrap">{item.summary}</p>
                                {item.outcome && (
                                  <div className="mt-3 p-3 rounded-xl bg-[#00D4AA]/5 border border-[#00D4AA]/10 text-teal-700 dark:text-teal-400">
                                    <span className="font-bold text-[10px] uppercase tracking-wider block mb-1">Key Outcome</span>
                                    <p className="font-medium text-xs">{item.outcome}</p>
                                  </div>
                                )}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )
                  })}
                </div>
              </motion.div>
            )}

            {/* 4. Action items checklists */}
            {showActionItems && (
              <motion.div 
                id="action-items" 
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.24 }}
                className="scroll-mt-6"
              >
                <div className="flex items-center gap-2 mb-4">
                  <div className="h-3.5 w-1 bg-[#8B5CF6] rounded-full" />
                  <h2 className="text-[1.1rem] font-bold text-slate-900 dark:text-slate-100 font-sans-humanist">Action Items</h2>
                </div>
                <div className="bg-white dark:bg-[#151728] rounded-2xl p-6 border border-slate-200/60 dark:border-white/5 shadow-sm flex flex-col gap-4">
                  {mom.action_items.map((item: any, i: number) => {
                    const isCompleted = !!completedActions[i]
                    const initials = item.owner
                      ? item.owner.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()
                      : '?'
                    return (
                      <div 
                        key={i}
                        className={`flex items-start gap-4 p-3.5 rounded-xl border transition-all duration-300 ${
                          isCompleted 
                            ? 'bg-slate-50/50 dark:bg-white/[0.005] border-slate-200/30 dark:border-white/[0.02] opacity-60' 
                            : 'bg-slate-50/30 dark:bg-white/[0.01] border-slate-200/50 dark:border-white/5 hover:border-slate-300 dark:hover:border-white/10'
                        }`}
                      >
                        {/* Checkbox Trigger */}
                        <button
                          onClick={() => setCompletedActions(prev => ({ ...prev, [i]: !prev[i] }))}
                          className="mt-0.5 text-slate-400 hover:text-[#8B5CF6] transition-colors focus:outline-none shrink-0"
                        >
                          {isCompleted ? (
                            <CheckSquare className="h-4.5 w-4.5 text-[#8B5CF6] dark:text-purple-400" />
                          ) : (
                            <Square className="h-4.5 w-4.5 text-slate-400 dark:text-slate-600" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <span 
                            className={`text-[13px] font-medium text-slate-700 dark:text-slate-300 leading-relaxed ${
                              isCompleted ? 'line-through text-slate-400 dark:text-slate-500' : ''
                            }`}
                          >
                            {item.task}
                          </span>

                          <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-center">
                            {/* Owner chip */}
                            {item.owner && (
                              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200/50 dark:border-white/5 text-[10px] font-medium">
                                <div className="h-4 w-4 rounded-full bg-[#8B5CF6]/10 text-[#8B5CF6] dark:text-purple-300 flex items-center justify-center text-[8px] font-black">
                                  {initials}
                                </div>
                                <span className="text-slate-600 dark:text-slate-300 font-semibold">{item.owner}</span>
                              </div>
                            )}

                            {/* Due date */}
                            {item.due_date && (
                              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-100/50 dark:bg-white/[0.02] border border-slate-200/30 dark:border-white/[0.02] px-2 py-0.5 rounded">
                                Due: {item.due_date}
                              </span>
                            )}

                            {/* Priority */}
                            {item.priority && (
                              <span className={`text-[9px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded-full ${
                                item.priority === 'High' 
                                  ? 'bg-red-500/10 text-red-500 border border-red-500/20' 
                                  : item.priority === 'Medium'
                                  ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                                  : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                              }`}>
                                {item.priority}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </motion.div>
            )}

            {/* 5. Decisions cards */}
            {showDecisions && (
              <motion.div 
                id="decisions" 
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.32 }}
                className="scroll-mt-6"
              >
                <div className="flex items-center gap-2 mb-4">
                  <div className="h-3.5 w-1 bg-[#8B5CF6] rounded-full" />
                  <h2 className="text-[1.1rem] font-bold text-slate-900 dark:text-slate-100 font-sans-humanist">Decisions Made</h2>
                </div>
                <div className="grid grid-cols-1 gap-4">
                  {mom.decisions.map((item: any, i: number) => (
                    <div 
                      key={i}
                      className="bg-white dark:bg-[#151728] rounded-xl border border-slate-200/60 dark:border-white/5 p-5 shadow-sm flex items-start gap-4 relative overflow-hidden"
                    >
                      {/* Number bullet */}
                      <div className="h-6 w-6 rounded-full bg-[#8B5CF6]/10 text-[#8B5CF6] dark:text-purple-300 flex items-center justify-center text-xs font-black shrink-0">
                        {i + 1}
                      </div>
                      
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-snug">
                          {item.decision}
                        </h3>
                        
                        {item.rationale && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed italic">
                            Rationale: {item.rationale}
                          </p>
                        )}

                        {item.decided_by && (
                          <div className="mt-3 flex items-center gap-2">
                            <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Decided by:</span>
                            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-350 bg-slate-100 dark:bg-white/5 border border-slate-200/50 dark:border-white/5 px-2 py-0.5 rounded-full">
                              {item.decided_by}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* 6. Risks Callout */}
            {showRisks && (
              <motion.div 
                id="risks-and-concerns" 
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.4 }}
                className="scroll-mt-6"
              >
                <div className="flex items-center gap-2 mb-4">
                  <div className="h-3.5 w-1 bg-[#8B5CF6] rounded-full" />
                  <h2 className="text-[1.1rem] font-bold text-slate-900 dark:text-slate-100 font-sans-humanist">Risks & Concerns</h2>
                </div>
                <div className="grid grid-cols-1 gap-4">
                  {mom.risks_and_concerns.map((item: any, i: number) => (
                    <div 
                      key={i}
                      className="bg-white dark:bg-[#151728] rounded-xl border border-slate-200/60 dark:border-white/5 p-5 shadow-sm flex items-start gap-4 relative overflow-hidden"
                    >
                      {/* Number bullet */}
                      <div className="h-6 w-6 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center text-xs font-black shrink-0">
                        {i + 1}
                      </div>
                      
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-snug">
                          {item.risk}
                        </h3>
                        
                        {item.impact && (
                          <div className="mt-2 p-2.5 rounded-lg bg-amber-500/[0.03] border border-amber-500/10 text-xs text-amber-600 dark:text-amber-400 font-medium">
                            <strong>Impact:</strong> {item.impact}
                          </div>
                        )}

                        {item.raised_by && (
                          <div className="mt-3 flex items-center gap-2">
                            <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">Raised by:</span>
                            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-350 bg-slate-100 dark:bg-white/5 border border-slate-200/50 dark:border-white/5 px-2 py-0.5 rounded-full">
                              {item.raised_by}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </div>
        </div>
      </div>

      {/* ── Scoped AI Copilot FAB ── */}
      <div 
        className="fixed bottom-6 right-6 z-40"
        onMouseEnter={() => setHoverFab(true)}
        onMouseLeave={() => setHoverFab(false)}
      >
        <AnimatePresence>
          {hoverFab && !isDrawerOpen && (
            <motion.div 
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              className="absolute right-14 top-2 bg-slate-900 dark:bg-slate-800 text-white font-bold text-[10px] tracking-wider uppercase px-3 py-1.5 rounded-lg shadow-md whitespace-nowrap pointer-events-none"
            >
              Ask about this meeting
            </motion.div>
          )}
        </AnimatePresence>

        <button
          onClick={() => setIsDrawerOpen(prev => !prev)}
          className="h-12 w-12 rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#6D28D9] shadow-lg shadow-purple-500/30 flex items-center justify-center text-white transition-all duration-300 hover:scale-105 active:scale-95 focus:outline-none"
        >
          {isDrawerOpen ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-5 w-5">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          ) : (
            <Sparkles className="h-5 w-5 text-white animate-pulse" />
          )}
        </button>
      </div>

      {/* ── Scoped Chat Drawer (Slide-up bottom-right) ── */}
      <AnimatePresence>
        {isDrawerOpen && (
          <motion.div
            initial={{ y: '100%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 220 }}
            className="fixed bottom-22 right-6 z-50 w-[380px] h-[500px] rounded-2xl bg-white dark:bg-[#151728] border border-slate-200 dark:border-white/5 shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="bg-[#8B5CF6] text-white px-4 py-3 flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-purple-200" />
                <span className="font-bold text-xs tracking-wider uppercase">FI Scoped Copilot</span>
              </div>
              <button 
                onClick={() => setIsDrawerOpen(false)}
                className="text-white/60 hover:text-white transition-colors focus:outline-none"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4.5 w-4.5">
                  <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            {/* Chat messages */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 min-h-0 bg-slate-50/[0.5] dark:bg-slate-950/[0.2]">
              {chatMessages.map((msg, i) => (
                <div 
                  key={i} 
                  className={`flex flex-col max-w-[85%] ${
                    msg.role === 'user' ? 'self-end items-end' : 'self-start items-start'
                  }`}
                >
                  <div className={`px-3 py-2 rounded-2xl text-[12px] leading-relaxed font-medium ${
                    msg.role === 'user' 
                      ? 'bg-[#8B5CF6] text-white rounded-tr-sm' 
                      : 'bg-white dark:bg-[#1f223a] text-slate-800 dark:text-slate-200 border border-slate-100 dark:border-white/[0.04] rounded-tl-sm shadow-sm'
                  }`}>
                    {msg.text || (drawerLoading && i === chatMessages.length - 1 ? (
                      <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                    ) : '')}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Input area */}
            <div className="p-3 border-t border-slate-200/60 dark:border-white/5 flex gap-2 items-center bg-white dark:bg-[#151728]">
              <input
                type="text"
                placeholder="Ask about this meeting..."
                value={inputVal}
                onChange={e => setInputVal(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={drawerLoading}
                className="flex-1 rounded-xl border border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-[#0D0F1A] text-[12px] px-3.5 py-2 focus:outline-none focus:ring-1 focus:ring-[#8B5CF6] text-slate-800 dark:text-white"
              />
              <button
                onClick={handleSendMessage}
                disabled={!inputVal.trim() || drawerLoading}
                className="h-8 w-8 rounded-lg bg-[#8B5CF6] hover:bg-[#6D28D9] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-white shrink-0 shadow transition-all active:scale-95"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-4 w-4">
                  <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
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

function getActionItemCount(record: GeneratedMOMRecord) {
  return (record.mom.action_items?.length ?? (record.mom as any).actionItemsVendor?.length ?? 0) + ((record.mom as any).actionItemsClient?.length ?? 0)
}
