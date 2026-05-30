import { useEffect, useState } from 'react'
import { ClipboardList, FileText, RotateCcw, ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PremiumSelect } from '../components/ui/premium-select'
import { useMOMStore, MOM_STEPS, type MOMStep } from '../store/momStore'
import { useMOMTemplateStore } from '../store/momTemplateStore'
import { useTranscriptStore } from '../store/transcriptStore'
import { useSettingsStore } from '../store/settingsStore'
import { formatTranscriptAsTxt } from '../utils/transcriptFormatter'
import { MOM_TEMPLATES } from '../utils/momTemplates'
import { TranscriptReview } from '../components/mom/TranscriptReview'
import { GapChatInterface } from '../components/mom/GapChatInterface'
import { MOMPreview } from '../components/mom/MOMPreview'
import { FSDView } from '../components/FSDView'

type PageTab = 'mom' | 'fsd'

const stepLabels: Record<MOMStep, string> = {
  review: 'Review & Generate',
  gaps: 'Add Context',
  preview: 'Preview & Export',
}

interface Props {
  onStartNewMOM: () => void
  setView?: (view: any) => void
  initialTab?: PageTab
}

export default function MOMPage({ onStartNewMOM, setView, initialTab = 'mom' }: Props) {
  const currentStep = useMOMStore(s => s.currentStep)
  const transcriptText = useMOMStore(s => s.transcriptText)
  const workflowStartedAt = useMOMStore(s => s.workflowStartedAt)
  const setTranscript = useMOMStore(s => s.setTranscript)
  const resetMOM = useMOMStore(s => s.resetMOM)
  const maxStepIndex = useMOMStore(s => s.maxStepIndex)
  const goToStep = useMOMStore(s => s.goToStep)
  const segments = useTranscriptStore(s => s.segments)
  const meetingStartTime = useTranscriptStore(s => s.meetingStartTime)
  const meetingType = useTranscriptStore(s => s.meetingType)
  const defaultAttendees = useSettingsStore(s => s.defaultAttendees)
  const selectedTemplateId = useMOMTemplateStore(s => s.selectedTemplateId)
  const setSelectedTemplateId = useMOMTemplateStore(s => s.setSelectedTemplateId)

  const isBAMode = meetingType === 'requirement_gathering'
  const [activeTab, setActiveTab] = useState<PageTab>(initialTab)

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab)
    }
  }, [initialTab])

  const [showResumeBanner] = useState(() => {
    const { transcriptText: t, currentStep: s, gapAnalysis: g } = useMOMStore.getState()
    return t.trim().length > 0 && (s !== 'review' || g !== null)
  })
  const [resumeDismissed, setResumeDismissed] = useState(false)

  useEffect(() => {
    if (!transcriptText.trim() && segments.length > 0) {
      setTranscript(formatTranscriptAsTxt(segments, meetingStartTime, defaultAttendees), 'Current transcript')
    }
  }, [defaultAttendees, meetingStartTime, segments, setTranscript, transcriptText])

  return (
    <div className="page-shell flex h-full min-h-0 flex-col">
      <div className="glass shrink-0 border-b border-border/50 px-4 py-3">
        <div className="flex items-center gap-2.5">
          {setView && (
            <button
              onClick={() => setView('history')}
              className="p-1 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-muted-foreground hover:text-foreground transition-all mr-1"
              title="Go back to History"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400">
            <ClipboardList className="h-3.5 w-3.5" />
          </div>
          <h1 className="panel-title text-base font-bold text-foreground/90">Generate MOM</h1>

          {/* BA Mode tab switcher */}
          {isBAMode && (
            <div className="ml-4 flex items-center gap-1 rounded-xl border border-border/50 bg-card/40 p-0.5">
              <button
                type="button"
                onClick={() => setActiveTab('mom')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${activeTab === 'mom' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                MOM
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('fsd')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${activeTab === 'fsd' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                <FileText className="h-3 w-3" />
                BRD
              </button>
            </div>
          )}
        </div>

        {/* MOM step nav — only shown on MOM tab */}
        {activeTab === 'mom' && (
          <div className="relative mt-4 flex flex-wrap items-center gap-4">
            <div className="relative flex flex-wrap items-center gap-6 md:gap-8">
              {MOM_STEPS.map((step, index) => {
                const active = currentStep === step
                const unlocked = index <= maxStepIndex
                const completed = index < maxStepIndex
                const isStepThree = index === 2

                return (
                  <div key={step} className="flex flex-col items-center gap-1">
                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() => goToStep(step)}
                      className={`relative z-10 flex h-8 items-center gap-2 rounded-xl px-3.5 py-1 text-xs font-semibold transition-all duration-300 ${
                        active
                          ? isStepThree
                            ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-[0_0_15px_rgba(139,92,246,0.5)] scale-105'
                            : 'bg-primary text-primary-foreground shadow-md scale-105'
                          : completed
                          ? 'border border-teal-500 bg-teal-500/10 text-teal-600 dark:text-teal-400'
                          : 'border border-border bg-card/60 text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold ${
                          completed
                            ? 'bg-teal-500 text-white'
                            : active
                            ? 'bg-white/20 text-current'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {completed ? '✓' : index + 1}
                      </span>
                      <span>{stepLabels[step]}</span>
                    </button>
                    <span className="text-[10px] font-medium text-muted-foreground/75 tracking-wide">
                      Step {index + 1}
                    </span>
                  </div>
                )
              })}
            </div>
            <div className="ml-auto flex items-center">
              <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 shadow-sm text-xs font-medium text-foreground">
                <FileText className="h-3.5 w-3.5 text-violet-500 shrink-0" />
                <span className="text-muted-foreground mr-1">Template:</span>
                <PremiumSelect
                  value={selectedTemplateId}
                  onChange={event => setSelectedTemplateId(event.target.value)}
                  title="MOM template"
                  className="h-5 bg-transparent border-none text-xs font-semibold p-0 focus:ring-0 focus:outline-none cursor-pointer"
                >
                  {MOM_TEMPLATES.map(template => (
                    <option key={template.id} value={template.id}>{template.name}</option>
                  ))}
                </PremiumSelect>
              </div>
            </div>
          </div>
        )}
      </div>

      {activeTab === 'mom' && showResumeBanner && !resumeDismissed && (
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-6 py-2.5 text-sm">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
            <RotateCcw className="h-4 w-4 shrink-0" />
            <span>
              Previous MOM session restored
              {workflowStartedAt ? ` · ${new Date(workflowStartedAt).toLocaleString()}` : ''}.
            </span>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="outline" onClick={() => setResumeDismissed(true)}>
              Resume
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { resetMOM(); setResumeDismissed(true) }}>
              Start fresh
            </Button>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden px-4 py-3">
        <div className="mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col">
          {activeTab === 'fsd' ? (
            <FSDView />
          ) : (
            <>
              {currentStep === 'review' && <TranscriptReview />}
              {currentStep === 'gaps' && <GapChatInterface />}
              {currentStep === 'preview' && <MOMPreview onStartNewMOM={onStartNewMOM} />}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
