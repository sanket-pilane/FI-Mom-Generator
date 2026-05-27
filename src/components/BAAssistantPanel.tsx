import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Loader2,
  MessageSquare,
  Pencil,
  RefreshCw,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useBAStore } from '../store/baStore'
import { useTranscriptStore } from '../store/transcriptStore'
import { analyzeLiveTranscriptForBA, type AgendaItem } from '../utils/baAi'

const ANALYSIS_INTERVAL_MS = 60_000
const MIN_NEW_SEGMENTS = 4
const COPY_FEEDBACK_MS = 2000
const DEFAULT_WIDTH = 288
const MIN_WIDTH = 220
const MAX_WIDTH = 520

const TYPE_BADGE_CLASSES: Record<string, string> = {
  Functional: 'bg-blue-500/15 text-blue-400',
  'Business Rule': 'bg-amber-500/15 text-amber-400',
  'Non-Functional': 'bg-emerald-500/15 text-emerald-400',
  Integration: 'bg-violet-500/15 text-violet-400',
  'Out of Scope': 'bg-gray-500/15 text-gray-400',
}

const SECTION_KEYS = ['questions', 'gaps', 'requirements', 'agenda'] as const
type SectionKey = (typeof SECTION_KEYS)[number]

const SECTION_LABELS: Record<SectionKey, string> = {
  questions: 'Suggested Questions',
  gaps: 'Requirement Gaps',
  requirements: 'Captured Requirements',
  agenda: 'Agenda Coverage',
}

export function BAAssistantPanel() {
  const baContext = useBAStore(s => s.context)
  const pendingRequirements = useBAStore(s => s.pendingRequirements)
  const acceptedRequirements = useBAStore(s => s.acceptedRequirements)
  const isAnalyzing = useBAStore(s => s.isAnalyzing)
  const lastAnalyzedSegmentCount = useBAStore(s => s.lastAnalyzedSegmentCount)
  const acceptRequirement = useBAStore(s => s.acceptRequirement)
  const rejectRequirement = useBAStore(s => s.rejectRequirement)
  const mergePendingRequirements = useBAStore(s => s.mergePendingRequirements)
  const setAnalyzing = useBAStore(s => s.setAnalyzing)
  const setLastAnalyzedSegmentCount = useBAStore(s => s.setLastAnalyzedSegmentCount)

  const segments = useTranscriptStore(s => s.segments)
  const isRecording = useTranscriptStore(s => s.isRecording)

  const [suggestedQuestions, setSuggestedQuestions] = useState<string[]>([])
  const [requirementGaps, setRequirementGaps] = useState<string[]>([])
  const [agendaCoverage, setAgendaCoverage] = useState<AgendaItem[]>([])
  const [openSections, setOpenSections] = useState<Set<SectionKey>>(new Set(SECTION_KEYS))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [countdown, setCountdown] = useState(60)
  const [copied, setCopied] = useState<string | null>(null)

  // Panel resize + collapse
  const [panelWidth, setPanelWidth] = useState(DEFAULT_WIDTH)
  const [isCollapsed, setIsCollapsed] = useState(false)
  const resizeRef = useRef<{ startX: number; startW: number } | null>(null)

  const lastAnalysisTimeRef = useRef<number>(Date.now())
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const runAnalysis = useCallback(async (force = false) => {
    const currentSegments = useTranscriptStore.getState().segments
    const currentLastCount = useBAStore.getState().lastAnalyzedSegmentCount
    const ctx = useBAStore.getState().context

    if (!ctx) return
    if (!force && currentSegments.length <= currentLastCount + (MIN_NEW_SEGMENTS - 1)) return

    // A1: Topic-aware sliding window — detect speaker/pause boundaries
    const MAX_CHARS = 8000
    let chunkSegments: typeof currentSegments = []
    let charCount = 0

    // Walk backwards from latest segment, collecting until char limit
    for (let i = currentSegments.length - 1; i >= 0 && charCount < MAX_CHARS; i--) {
      const seg = currentSegments[i]
      const segText = `${seg.speakerName}: ${seg.text}`
      charCount += segText.length + 1 // +1 for newline
      chunkSegments.unshift(seg)
    }

    // Ensure we don't cut mid-speaker-turn: if first segment's speaker matches previous, include previous too
    const firstIdx = currentSegments.indexOf(chunkSegments[0])
    if (firstIdx > 0 && currentSegments[firstIdx - 1].speakerName === chunkSegments[0].speakerName) {
      chunkSegments.unshift(currentSegments[firstIdx - 1])
    }

    const chunk = chunkSegments
      .map(seg => `${seg.speakerName}: ${seg.text}`)
      .join('\n')

    const agendaItems = ctx.agendaTopics
      ? ctx.agendaTopics.split(',').map(s => s.trim()).filter(Boolean)
      : []

    const acceptedCount = useBAStore.getState().acceptedRequirements.length

    setAnalyzing(true)
    lastAnalysisTimeRef.current = Date.now()

    try {
      const result = await analyzeLiveTranscriptForBA(chunk, ctx, agendaItems, acceptedCount)
      mergePendingRequirements(result.capturedRequirements)
      setSuggestedQuestions(result.suggestedQuestions)
      setRequirementGaps(result.requirementGaps)
      setAgendaCoverage(result.agendaCoverage)
      setLastAnalyzedSegmentCount(useTranscriptStore.getState().segments.length)
    } catch (err) {
      console.error('[BAAssistantPanel] Analysis failed:', err)
    } finally {
      setAnalyzing(false)
    }
  }, [mergePendingRequirements, setAnalyzing, setLastAnalyzedSegmentCount])

  useEffect(() => {
    if (!isRecording) return
    const id = setInterval(() => { runAnalysis() }, ANALYSIS_INTERVAL_MS)
    return () => clearInterval(id)
  }, [isRecording, runAnalysis])

  useEffect(() => {
    if (!isRecording) return
    const id = setInterval(() => {
      setCountdown(prev => (prev <= 1 ? 60 : prev - 1))
    }, 1_000)
    return () => clearInterval(id)
  }, [isRecording])

  useEffect(() => { setCountdown(60) }, [lastAnalyzedSegmentCount])

  useEffect(() => {
    if (!isRecording) return
    if (segments.length > lastAnalyzedSegmentCount + MIN_NEW_SEGMENTS) runAnalysis()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Mouse-drag resize
  const onResizeMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    resizeRef.current = { startX: e.clientX, startW: panelWidth }

    const onMove = (e: MouseEvent) => {
      if (!resizeRef.current) return
      const delta = resizeRef.current.startX - e.clientX
      setPanelWidth(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, resizeRef.current.startW + delta)))
    }
    const onUp = () => {
      resizeRef.current = null
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }, [panelWidth])

  const toggleSection = (key: SectionKey) => {
    setOpenSections(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const expandAll = () => setOpenSections(new Set(SECTION_KEYS))
  const collapseAll = () => setOpenSections(new Set())

  const handleCopy = (question: string) => {
    navigator.clipboard.writeText(question).catch(err => console.error('[BAAssistantPanel] Clipboard write failed:', err))
    setCopied(question)
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    copyTimerRef.current = setTimeout(() => setCopied(null), COPY_FEEDBACK_MS)
  }

  const handleAccept = (id: string) => {
    if (editingId === id) {
      acceptRequirement(id, editText.trim() || undefined)
      setEditingId(null)
      setEditText('')
    } else {
      acceptRequirement(id)
    }
  }

  const handleReject = (id: string) => {
    rejectRequirement(id)
    if (editingId === id) {
      setEditingId(null)
      setEditText('')
    }
  }

  const handleEdit = (id: string, currentText: string) => {
    setEditingId(id)
    setEditText(currentText)
  }

  const SectionHeader = ({ sectionKey, count }: { sectionKey: SectionKey; count?: number }) => {
    const isOpen = openSections.has(sectionKey)
    return (
      <button
        type="button"
        onClick={() => toggleSection(sectionKey)}
        className="flex w-full items-center justify-between px-3 py-2 text-left transition-colors hover:bg-white/5"
      >
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {SECTION_LABELS[sectionKey]}
          {count !== undefined && count > 0 && (
            <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-bold text-primary">
              {count}
            </span>
          )}
        </span>
        {isOpen ? (
          <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        )}
      </button>
    )
  }

  // ── Collapsed strip ───────────────────────────────────────────────────────────
  if (isCollapsed) {
    return (
      <div
        className="relative flex shrink-0 select-none flex-col border-l border-border/50 bg-card/30"
        style={{ width: 40 }}
      >
        {/* Resize grip */}
        <div
          className="absolute inset-y-0 left-0 w-1.5 cursor-col-resize transition-colors hover:bg-primary/40"
          onMouseDown={onResizeMouseDown}
        />
        <div className="flex flex-1 flex-col items-center gap-3 py-4">
          <button
            type="button"
            onClick={() => setIsCollapsed(false)}
            className="rounded-md p-1.5 transition-colors hover:bg-white/10"
            title="Expand BA Assistant"
          >
            <ChevronLeft className="h-4 w-4 text-muted-foreground" />
          </button>
          <span
            className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/50"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
          >
            BA
          </span>
          {isAnalyzing && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
          {pendingRequirements.length > 0 && (
            <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-400 tabular-nums">
              {pendingRequirements.length}
            </span>
          )}
          {acceptedRequirements.length > 0 && (
            <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400 tabular-nums">
              {acceptedRequirements.length}
            </span>
          )}
        </div>
      </div>
    )
  }

  // ── No context ────────────────────────────────────────────────────────────────
  if (!baContext) {
    return (
      <div
        className="relative flex shrink-0 select-none flex-col items-center justify-center gap-3 border-l border-border/50 bg-card/30 p-6 text-center"
        style={{ width: panelWidth }}
      >
        {/* Resize grip */}
        <div
          className="absolute inset-y-0 left-0 w-1.5 cursor-col-resize transition-colors hover:bg-primary/40"
          onMouseDown={onResizeMouseDown}
        />
        {/* Collapse btn */}
        <button
          type="button"
          onClick={() => setIsCollapsed(true)}
          className="absolute right-2 top-2 rounded p-1 transition-colors hover:bg-white/10"
          title="Collapse panel"
        >
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
        <AlertCircle className="h-8 w-8 text-muted-foreground/50" />
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">No BA context set</p>
          <p className="text-xs text-muted-foreground">
            Set up a requirement gathering context before starting the recording.
          </p>
        </div>
      </div>
    )
  }

  // ── Full panel ────────────────────────────────────────────────────────────────
  return (
    <div
      className="relative flex shrink-0 select-none flex-col border-l border-border/50 bg-card/30"
      style={{ width: panelWidth }}
    >
      {/* Resize grip */}
      <div
        className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize transition-colors hover:bg-primary/40 active:bg-primary/60"
        onMouseDown={onResizeMouseDown}
      />

      {/* Header */}
      <div className="surface-subtle shrink-0 border-b border-border/50 px-3 py-2.5">
        <div className="flex items-center justify-between">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-500/15">
              <BookOpen className="h-3.5 w-3.5 text-blue-400" />
            </div>
            <div className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">BA Assistant</span>
              {(baContext.projectName || baContext.clientName) && (
                <span className="block truncate text-[10px] text-muted-foreground">
                  {[baContext.projectName, baContext.clientName].filter(Boolean).join(' · ')}
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Badge className="border-emerald-500/30 bg-emerald-500/12 text-[10px] text-emerald-400">
              Active
            </Badge>
            <button
              type="button"
              onClick={() => setIsCollapsed(true)}
              title="Collapse panel"
              className="rounded p-1 transition-colors hover:bg-white/10"
            >
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          </div>
        </div>

        {/* Stats + Analyze Now */}
        <div className="mt-2 flex items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-1">
            <span className="text-[10px] font-bold tabular-nums text-amber-400">{pendingRequirements.length}</span>
            <span className="text-[10px] text-muted-foreground">pending</span>
          </div>
          <div className="flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-1">
            <span className="text-[10px] font-bold tabular-nums text-emerald-400">{acceptedRequirements.length}</span>
            <span className="text-[10px] text-muted-foreground">accepted</span>
          </div>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => runAnalysis(true)}
            disabled={isAnalyzing || !isRecording}
            title={isRecording ? 'Run analysis now' : 'Recording must be active'}
            className="flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary transition-colors hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw className="h-2.5 w-2.5" />
            {isAnalyzing ? 'Analyzing…' : 'Analyze Now'}
          </button>
        </div>

        {/* Countdown */}
        <div className="mt-1.5 flex items-center gap-1.5">
          {isAnalyzing ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-primary" />
              <span className="text-[11px] text-primary">Analyzing...</span>
            </>
          ) : (
            <>
              <ClipboardCheck className="h-3 w-3 text-muted-foreground/70" />
              <span className="text-[11px] text-muted-foreground">
                Next in: <span className="font-medium tabular-nums text-foreground/80">{countdown}s</span>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Quick actions */}
      <div className="flex shrink-0 items-center gap-2 border-b border-border/40 px-3 py-1.5">
        <span className="text-[10px] text-muted-foreground/40">Sections:</span>
        <button
          type="button"
          onClick={expandAll}
          className="text-[10px] text-primary/70 transition-colors hover:text-primary"
        >
          Expand all
        </button>
        <span className="text-muted-foreground/30">·</span>
        <button
          type="button"
          onClick={collapseAll}
          className="text-[10px] text-primary/70 transition-colors hover:text-primary"
        >
          Collapse all
        </button>
        {baContext.moduleDiscussed && (
          <>
            <span className="text-muted-foreground/30">·</span>
            <span className="truncate text-[10px] text-muted-foreground/60" title={baContext.moduleDiscussed}>
              {baContext.moduleDiscussed}
            </span>
          </>
        )}
      </div>

      {/* Scrollable content */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="divide-y divide-border/40 pb-4">

          {/* Suggested Questions */}
          <div>
            <SectionHeader sectionKey="questions" count={suggestedQuestions.length} />
            {openSections.has('questions') && (
              <div className="space-y-1 px-2 pb-2">
                {suggestedQuestions.length === 0 ? (
                  <p className="px-1 py-2 text-[11px] text-muted-foreground/60">
                    Questions will appear after the first analysis.
                  </p>
                ) : (
                  suggestedQuestions.map((q, i) => (
                    <div
                      key={i}
                      className="surface-subtle group flex items-start gap-2 rounded-lg px-2.5 py-2"
                    >
                      <MessageSquare className="mt-0.5 h-3 w-3 shrink-0 text-primary/60" />
                      <span className="flex-1 text-[11px] leading-relaxed text-foreground/90">{q}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(q)}
                        title="Copy question"
                        className="shrink-0 rounded p-0.5 opacity-0 transition-opacity hover:bg-white/10 group-hover:opacity-100"
                      >
                        {copied === q ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3 text-muted-foreground" />
                        )}
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Requirement Gaps */}
          <div>
            <SectionHeader sectionKey="gaps" count={requirementGaps.length} />
            {openSections.has('gaps') && (
              <div className="space-y-1 px-2 pb-2">
                {requirementGaps.length === 0 ? (
                  <p className="px-1 py-2 text-[11px] text-muted-foreground/60">
                    No gaps detected yet.
                  </p>
                ) : (
                  requirementGaps.map((gap, i) => (
                    <div
                      key={i}
                      className="surface-subtle flex items-start gap-2 rounded-lg px-2.5 py-2"
                    >
                      <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400/80" />
                      <span className="text-[11px] leading-relaxed text-foreground/90">{gap}</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Captured Requirements */}
          <div>
            <SectionHeader sectionKey="requirements" count={pendingRequirements.length} />
            {openSections.has('requirements') && (
              <div className="space-y-1.5 px-2 pb-2">
                {pendingRequirements.length === 0 ? (
                  <p className="px-1 py-2 text-[11px] text-muted-foreground/60">
                    Requirements will be captured as the meeting progresses.
                  </p>
                ) : (
                  pendingRequirements.map(req => (
                    <div key={req.id} className="surface-subtle rounded-lg px-2.5 py-2">
                      <div className="mb-1.5 flex flex-wrap items-center gap-1">
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${TYPE_BADGE_CLASSES[req.type] ?? TYPE_BADGE_CLASSES['Functional']}`}
                        >
                          {req.type}
                        </span>
                        {req.priority && (
                          <span className={`inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                            req.priority === 'Must' ? 'bg-rose-500/15 text-rose-400'
                            : req.priority === 'Should' ? 'bg-amber-500/15 text-amber-400'
                            : req.priority === 'Could' ? 'bg-sky-500/15 text-sky-400'
                            : 'bg-gray-500/15 text-gray-400'
                          }`}>
                            {req.priority}
                          </span>
                        )}
                        {req.confidence != null && (
                          <span className={`inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[9px] font-medium tabular-nums ${
                            req.confidence >= 0.8 ? 'bg-emerald-500/10 text-emerald-400'
                            : req.confidence >= 0.5 ? 'bg-amber-500/10 text-amber-400'
                            : 'bg-gray-500/10 text-gray-400'
                          }`}>
                            {Math.round(req.confidence * 100)}%
                          </span>
                        )}
                      </div>

                      {editingId === req.id ? (
                        <textarea
                          className="mb-2 w-full resize-none rounded-md border border-border/60 bg-background/60 px-2 py-1.5 text-[11px] leading-relaxed text-foreground outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/30"
                          rows={3}
                          value={editText}
                          onChange={e => setEditText(e.target.value)}
                          autoFocus
                        />
                      ) : (
                        <p className="mb-1.5 text-[11px] leading-relaxed text-foreground/90">{req.text}</p>
                      )}

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleAccept(req.id)}
                          className="h-6 gap-1 rounded-md bg-emerald-500/15 px-2 text-[10px] font-semibold text-emerald-400 hover:bg-emerald-500/25"
                          variant="ghost"
                        >
                          <Check className="h-2.5 w-2.5" />
                          Accept
                        </Button>
                        {editingId !== req.id && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleEdit(req.id, req.text)}
                            className="h-6 gap-1 rounded-md bg-blue-500/10 px-2 text-[10px] font-semibold text-blue-400 hover:bg-blue-500/20"
                            variant="ghost"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                            Edit
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleReject(req.id)}
                          className="h-6 gap-1 rounded-md bg-destructive/10 px-2 text-[10px] font-semibold text-destructive hover:bg-destructive/20"
                          variant="ghost"
                        >
                          <X className="h-2.5 w-2.5" />
                          Reject
                        </Button>
                      </div>
                    </div>
                  ))
                )}

                {acceptedRequirements.length > 0 && (
                  <p className="px-1 pt-1 text-[10px] text-muted-foreground/60">
                    Accepted so far:{' '}
                    <span className="font-semibold text-emerald-400">{acceptedRequirements.length}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Agenda Coverage */}
          <div>
            <SectionHeader sectionKey="agenda" />
            {openSections.has('agenda') && (
              <div className="space-y-1 px-2 pb-2">
                {agendaCoverage.length === 0 ? (
                  <p className="px-1 py-2 text-[11px] text-muted-foreground/60">
                    {baContext.agendaTopics
                      ? 'Coverage will update after the first analysis.'
                      : 'No agenda topics configured.'}
                  </p>
                ) : (
                  agendaCoverage.map((item, i) => (
                    <div key={i} className="flex items-start gap-2 px-1 py-1">
                      <span
                        className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[9px] ${
                          item.covered
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'border border-border/60 text-muted-foreground/50'
                        }`}
                      >
                        {item.covered ? <Check className="h-2 w-2" /> : '○'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span
                          className={`text-[11px] leading-snug ${
                            item.covered ? 'text-foreground/80' : 'text-muted-foreground'
                          }`}
                        >
                          {item.item}
                        </span>
                        {item.covered && item.summary && (
                          <p className="mt-0.5 text-[10px] text-muted-foreground/70">{item.summary}</p>
                        )}
                      </div>
                      <span
                        className={`ml-auto shrink-0 text-[9px] font-medium ${
                          item.covered ? 'text-emerald-400' : 'text-muted-foreground/50'
                        }`}
                      >
                        {item.covered ? 'covered' : 'pending'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

        </div>
      </ScrollArea>
    </div>
  )
}
