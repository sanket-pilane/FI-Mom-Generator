import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Loader2,
  MessageSquare,
  Zap,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useTranscriptStore, type MeetingType } from '../store/transcriptStore'
import {
  analyzeLiveTranscriptForSprintReview,
  analyzeLiveTranscriptForClientReview,
  type SprintLiveAnalysis,
  type ClientReviewLiveAnalysis,
} from '../utils/meetingAssistantAi'

const ANALYSIS_INTERVAL_MS = 60_000
const MIN_NEW_SEGMENTS = 5
const COPY_FEEDBACK_MS = 2000

type SprintSection = 'questions' | 'blockers' | 'completed' | 'demo' | 'retro'
type ClientSection = 'questions' | 'concerns' | 'approved' | 'changes' | 'pending'
type AnySection = SprintSection | ClientSection

const SPRINT_LABELS: Record<SprintSection, string> = {
  questions: 'Suggested Questions',
  blockers: 'Blockers',
  completed: 'Completed Stories',
  demo: 'Demo Highlights',
  retro: 'Retrospective',
}

const CLIENT_LABELS: Record<ClientSection, string> = {
  questions: 'Suggested Questions',
  concerns: 'Client Concerns',
  approved: 'Approved Items',
  changes: 'Change Requests',
  pending: 'Pending Decisions',
}

interface Props {
  meetingType: Extract<MeetingType, 'sprint_review' | 'client_review'>
}

export function MeetingAssistantPanel({ meetingType }: Props) {
  const segments = useTranscriptStore(s => s.segments)
  const isRecording = useTranscriptStore(s => s.isRecording)

  const isSprintType = meetingType === 'sprint_review'

  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [lastAnalyzedTick, setLastAnalyzedTick] = useState(0)
  const [countdown, setCountdown] = useState(60)
  const [copied, setCopied] = useState<string | null>(null)

  const [sprintData, setSprintData] = useState<SprintLiveAnalysis>({
    completedStories: [],
    blockedStories: [],
    demoHighlights: [],
    retroItems: { wentWell: [], toImprove: [] },
    suggestedQuestions: [],
  })
  const [clientData, setClientData] = useState<ClientReviewLiveAnalysis>({
    approvedItems: [],
    changeRequests: [],
    pendingDecisions: [],
    clientConcerns: [],
    suggestedQuestions: [],
  })

  const [openSections, setOpenSections] = useState<Set<AnySection>>(() =>
    new Set(
      isSprintType
        ? (['questions', 'blockers', 'completed', 'demo', 'retro'] as SprintSection[])
        : (['questions', 'concerns', 'approved', 'changes', 'pending'] as ClientSection[]),
    ),
  )

  const lastAnalyzedCountRef = useRef(0)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const runAnalysis = useCallback(async () => {
    const state = useTranscriptStore.getState()
    const currentSegments = state.segments
    if (currentSegments.length <= lastAnalyzedCountRef.current + (MIN_NEW_SEGMENTS - 1)) return

    const chunk = currentSegments
      .slice(-30)
      .map(seg => `${seg.speakerName}: ${seg.text}`)
      .join('\n')
    const context = state.meetingDomainContext

    setIsAnalyzing(true)
    try {
      if (meetingType === 'sprint_review') {
        const result = await analyzeLiveTranscriptForSprintReview(chunk, context)
        setSprintData(result)
      } else {
        const result = await analyzeLiveTranscriptForClientReview(chunk, context)
        setClientData(result)
      }
      lastAnalyzedCountRef.current = useTranscriptStore.getState().segments.length
      setLastAnalyzedTick(prev => prev + 1)
    } catch (err) {
      console.error('[MeetingAssistantPanel] Analysis failed:', err)
    } finally {
      setIsAnalyzing(false)
    }
  }, [meetingType])

  useEffect(() => {
    if (!isRecording) return
    const id = setInterval(runAnalysis, ANALYSIS_INTERVAL_MS)
    return () => clearInterval(id)
  }, [isRecording, runAnalysis])

  useEffect(() => {
    if (!isRecording) return
    const id = setInterval(() => setCountdown(prev => (prev <= 1 ? 60 : prev - 1)), 1_000)
    return () => clearInterval(id)
  }, [isRecording])

  useEffect(() => {
    setCountdown(60)
  }, [lastAnalyzedTick])

  useEffect(() => {
    if (!isRecording) return
    if (segments.length > lastAnalyzedCountRef.current + MIN_NEW_SEGMENTS) runAnalysis()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleSection = (key: AnySection) => {
    setOpenSections(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleCopy = (text: string) => {
    navigator.clipboard
      .writeText(text)
      .catch(err => console.error('[MeetingAssistantPanel] Clipboard failed:', err))
    setCopied(text)
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    copyTimerRef.current = setTimeout(() => setCopied(null), COPY_FEEDBACK_MS)
  }

  const SectionHeader = ({
    sectionKey,
    count,
  }: {
    sectionKey: AnySection
    count?: number
  }) => {
    const isOpen = openSections.has(sectionKey)
    const label = isSprintType
      ? SPRINT_LABELS[sectionKey as SprintSection]
      : CLIENT_LABELS[sectionKey as ClientSection]
    return (
      <button
        type="button"
        onClick={() => toggleSection(sectionKey)}
        className="flex w-full items-center justify-between px-3 py-2 text-left transition-colors hover:bg-white/5"
      >
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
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

  const EmptyNote = ({ text }: { text: string }) => (
    <p className="px-3 pb-2 text-[11px] text-muted-foreground/60">{text}</p>
  )

  return (
    <div className="flex w-72 shrink-0 flex-col border-l border-border/50 bg-card/30">
      {/* Header */}
      <div className="surface-subtle shrink-0 border-b border-border/50 px-3 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${isSprintType ? 'bg-orange-500/15' : 'bg-teal-500/15'}`}
            >
              <Zap
                className={`h-3.5 w-3.5 ${isSprintType ? 'text-orange-400' : 'text-teal-400'}`}
              />
            </div>
            <span className="text-sm font-semibold text-foreground">
              {isSprintType ? 'Sprint Assistant' : 'Client Review Assistant'}
            </span>
          </div>
          <Badge className="border-emerald-500/30 bg-emerald-500/12 text-[10px] text-emerald-400">
            Active
          </Badge>
        </div>
        <p className="mt-1 px-0.5 text-[11px] text-muted-foreground">
          {isSprintType ? 'Sprint Review Mode' : 'Client Review Mode'}
        </p>
        <div className="mt-1.5 flex items-center gap-1.5 px-0.5">
          {isAnalyzing ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-primary" />
              <span className="text-[11px] text-primary">Analyzing...</span>
            </>
          ) : (
            <>
              <ClipboardCheck className="h-3 w-3 text-muted-foreground/70" />
              <span className="text-[11px] text-muted-foreground">
                Next analysis in:{' '}
                <span className="font-medium tabular-nums text-foreground/80">{countdown}s</span>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Scrollable content */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="divide-y divide-border/40 pb-4">
          {isSprintType ? (
            <>
              {/* Sprint: Suggested Questions */}
              <div>
                <SectionHeader sectionKey="questions" count={sprintData.suggestedQuestions.length} />
                {openSections.has('questions') && (
                  <div className="space-y-1 px-2 pb-2">
                    {sprintData.suggestedQuestions.length === 0 ? (
                      <EmptyNote text="Questions appear after first analysis." />
                    ) : (
                      sprintData.suggestedQuestions.map((q, i) => (
                        <div
                          key={i}
                          className="surface-subtle group flex items-start gap-2 rounded-lg px-2.5 py-2"
                        >
                          <MessageSquare className="mt-0.5 h-3 w-3 shrink-0 text-primary/60" />
                          <span className="flex-1 text-[11px] leading-relaxed text-foreground/90">
                            {q}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(q)}
                            title="Copy"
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

              {/* Sprint: Blockers */}
              <div>
                <SectionHeader sectionKey="blockers" count={sprintData.blockedStories.length} />
                {openSections.has('blockers') && (
                  <div className="space-y-1 px-2 pb-2">
                    {sprintData.blockedStories.length === 0 ? (
                      <EmptyNote text="No blockers detected yet." />
                    ) : (
                      sprintData.blockedStories.map((item, i) => (
                        <div
                          key={i}
                          className="surface-subtle flex items-start gap-2 rounded-lg px-2.5 py-2"
                        >
                          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-red-400/80" />
                          <span className="text-[11px] leading-relaxed text-foreground/90">
                            {item}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Sprint: Completed Stories */}
              <div>
                <SectionHeader sectionKey="completed" count={sprintData.completedStories.length} />
                {openSections.has('completed') && (
                  <div className="space-y-1 px-2 pb-2">
                    {sprintData.completedStories.length === 0 ? (
                      <EmptyNote text="Completed stories appear as they're confirmed." />
                    ) : (
                      sprintData.completedStories.map((item, i) => (
                        <div
                          key={i}
                          className="surface-subtle flex items-start gap-2 rounded-lg px-2.5 py-2"
                        >
                          <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                          <span className="text-[11px] leading-relaxed text-foreground/90">
                            {item}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Sprint: Demo Highlights */}
              <div>
                <SectionHeader sectionKey="demo" count={sprintData.demoHighlights.length} />
                {openSections.has('demo') && (
                  <div className="space-y-1 px-2 pb-2">
                    {sprintData.demoHighlights.length === 0 ? (
                      <EmptyNote text="Demo highlights appear as features are presented." />
                    ) : (
                      sprintData.demoHighlights.map((item, i) => (
                        <div
                          key={i}
                          className="surface-subtle flex items-start gap-2 rounded-lg px-2.5 py-2"
                        >
                          <Zap className="mt-0.5 h-3 w-3 shrink-0 text-orange-400/80" />
                          <span className="text-[11px] leading-relaxed text-foreground/90">
                            {item}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Sprint: Retrospective */}
              <div>
                <SectionHeader sectionKey="retro" />
                {openSections.has('retro') && (
                  <div className="space-y-2 px-2 pb-2">
                    {sprintData.retroItems.wentWell.length === 0 &&
                    sprintData.retroItems.toImprove.length === 0 ? (
                      <EmptyNote text="Retrospective items appear as the team discusses them." />
                    ) : (
                      <>
                        {sprintData.retroItems.wentWell.length > 0 && (
                          <div>
                            <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-400/80">
                              Went Well
                            </p>
                            {sprintData.retroItems.wentWell.map((item, i) => (
                              <div
                                key={i}
                                className="surface-subtle mb-1 flex items-start gap-2 rounded-lg px-2.5 py-2"
                              >
                                <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                                <span className="text-[11px] leading-relaxed text-foreground/90">
                                  {item}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        {sprintData.retroItems.toImprove.length > 0 && (
                          <div>
                            <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-amber-400/80">
                              To Improve
                            </p>
                            {sprintData.retroItems.toImprove.map((item, i) => (
                              <div
                                key={i}
                                className="surface-subtle mb-1 flex items-start gap-2 rounded-lg px-2.5 py-2"
                              >
                                <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400/80" />
                                <span className="text-[11px] leading-relaxed text-foreground/90">
                                  {item}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Client: Suggested Questions */}
              <div>
                <SectionHeader sectionKey="questions" count={clientData.suggestedQuestions.length} />
                {openSections.has('questions') && (
                  <div className="space-y-1 px-2 pb-2">
                    {clientData.suggestedQuestions.length === 0 ? (
                      <EmptyNote text="Questions appear after first analysis." />
                    ) : (
                      clientData.suggestedQuestions.map((q, i) => (
                        <div
                          key={i}
                          className="surface-subtle group flex items-start gap-2 rounded-lg px-2.5 py-2"
                        >
                          <MessageSquare className="mt-0.5 h-3 w-3 shrink-0 text-primary/60" />
                          <span className="flex-1 text-[11px] leading-relaxed text-foreground/90">
                            {q}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(q)}
                            title="Copy"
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

              {/* Client: Concerns */}
              <div>
                <SectionHeader sectionKey="concerns" count={clientData.clientConcerns.length} />
                {openSections.has('concerns') && (
                  <div className="space-y-1 px-2 pb-2">
                    {clientData.clientConcerns.length === 0 ? (
                      <EmptyNote text="No client concerns detected yet." />
                    ) : (
                      clientData.clientConcerns.map((item, i) => (
                        <div
                          key={i}
                          className="surface-subtle flex items-start gap-2 rounded-lg px-2.5 py-2"
                        >
                          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-amber-400/80" />
                          <span className="text-[11px] leading-relaxed text-foreground/90">
                            {item}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Client: Approved Items */}
              <div>
                <SectionHeader sectionKey="approved" count={clientData.approvedItems.length} />
                {openSections.has('approved') && (
                  <div className="space-y-1 px-2 pb-2">
                    {clientData.approvedItems.length === 0 ? (
                      <EmptyNote text="Approved items appear as client confirms them." />
                    ) : (
                      clientData.approvedItems.map((item, i) => (
                        <div
                          key={i}
                          className="surface-subtle flex items-start gap-2 rounded-lg px-2.5 py-2"
                        >
                          <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                          <span className="text-[11px] leading-relaxed text-foreground/90">
                            {item}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Client: Change Requests */}
              <div>
                <SectionHeader sectionKey="changes" count={clientData.changeRequests.length} />
                {openSections.has('changes') && (
                  <div className="space-y-1 px-2 pb-2">
                    {clientData.changeRequests.length === 0 ? (
                      <EmptyNote text="Change requests appear as client raises them." />
                    ) : (
                      clientData.changeRequests.map((item, i) => (
                        <div
                          key={i}
                          className="surface-subtle flex items-start gap-2 rounded-lg px-2.5 py-2"
                        >
                          <Zap className="mt-0.5 h-3 w-3 shrink-0 text-teal-400/80" />
                          <span className="text-[11px] leading-relaxed text-foreground/90">
                            {item}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Client: Pending Decisions */}
              <div>
                <SectionHeader sectionKey="pending" count={clientData.pendingDecisions.length} />
                {openSections.has('pending') && (
                  <div className="space-y-1 px-2 pb-2">
                    {clientData.pendingDecisions.length === 0 ? (
                      <EmptyNote text="Pending decisions appear as items are raised but unresolved." />
                    ) : (
                      clientData.pendingDecisions.map((item, i) => (
                        <div
                          key={i}
                          className="surface-subtle flex items-start gap-2 rounded-lg px-2.5 py-2"
                        >
                          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-red-400/70" />
                          <span className="text-[11px] leading-relaxed text-foreground/90">
                            {item}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
