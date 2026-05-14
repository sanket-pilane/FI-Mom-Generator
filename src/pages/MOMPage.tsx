import { useEffect, useState } from 'react'
import { Check, ClipboardList, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useMOMStore, MOM_STEPS, type MOMStep } from '../store/momStore'
import { useMOMTemplateStore } from '../store/momTemplateStore'
import { useTranscriptStore } from '../store/transcriptStore'
import { useSettingsStore } from '../store/settingsStore'
import { formatTranscriptAsTxt } from '../utils/transcriptFormatter'
import { MOM_TEMPLATES } from '../utils/momTemplates'
import { TranscriptReview } from '../components/mom/TranscriptReview'
import { GapChatInterface } from '../components/mom/GapChatInterface'
import { MOMPreview } from '../components/mom/MOMPreview'

const stepLabels: Record<MOMStep, string> = {
  review: 'Review & Generate',
  gaps: 'Add Context',
  preview: 'Preview & Export',
}

interface Props {
  onStartNewMOM: () => void
}

export default function MOMPage({ onStartNewMOM }: Props) {
  const currentStep = useMOMStore(s => s.currentStep)
  const transcriptText = useMOMStore(s => s.transcriptText)
  const workflowStartedAt = useMOMStore(s => s.workflowStartedAt)
  const setTranscript = useMOMStore(s => s.setTranscript)
  const resetMOM = useMOMStore(s => s.resetMOM)
  const maxStepIndex = useMOMStore(s => s.maxStepIndex)
  const goToStep = useMOMStore(s => s.goToStep)
  const segments = useTranscriptStore(s => s.segments)
  const meetingStartTime = useTranscriptStore(s => s.meetingStartTime)
  const defaultAttendees = useSettingsStore(s => s.defaultAttendees)
  const selectedTemplateId = useMOMTemplateStore(s => s.selectedTemplateId)
  const setSelectedTemplateId = useMOMTemplateStore(s => s.setSelectedTemplateId)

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
      <div className="glass shrink-0 border-b border-border/50 px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400">
            <ClipboardList className="h-5 w-5" />
          </div>
          <div>
            <h1 className="panel-title text-2xl font-bold text-foreground/90">Generate MOM</h1>
            <p className="text-sm text-muted-foreground/80 mt-1">Review transcript, fill context gaps, and generate final meeting minutes.</p>
          </div>
        </div>
        <div className="relative mt-5 flex flex-wrap items-center gap-3">
          <div className="absolute left-0 top-1/2 h-0.5 w-[300px] -translate-y-1/2 bg-muted-foreground/20 hidden md:block" />
          {MOM_STEPS.map((step, index) => {
            const active = currentStep === step
            const unlocked = index <= maxStepIndex
            const completed = index < maxStepIndex
            return (
              <Button
                key={step}
                variant={active ? 'default' : 'outline'}
                size="sm"
                disabled={!unlocked}
                onClick={() => goToStep(step)}
                className={`relative z-10 gap-2 transition-all duration-300 ${active ? 'shadow-soft shadow-hover-lift scale-105 bg-primary text-primary-foreground' : 'border-border/60 bg-card/60'}`}
              >
                <span className={`flex h-5 w-5 items-center justify-center rounded-full border border-current text-[11px] ${completed ? 'bg-primary/20 text-primary border-primary' : ''}`}>
                  {completed ? <Check className="h-3 w-3" /> : index + 1}
                </span>
                {stepLabels[step]}
              </Button>
            )
          })}
          <div className="ml-auto">
            <select
              value={selectedTemplateId}
              onChange={event => setSelectedTemplateId(event.target.value)}
              className="h-10 rounded-xl border border-border/60 bg-card/65 px-3 text-sm shadow-soft transition hover:border-primary/50"
              title="MOM template"
            >
              {MOM_TEMPLATES.map(template => (
                <option key={template.id} value={template.id}>{template.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {showResumeBanner && !resumeDismissed && (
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

      <div className="min-h-0 flex-1 overflow-hidden px-6 py-5">
        <div className="mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col">
          {currentStep === 'review' && <TranscriptReview />}
          {currentStep === 'gaps' && <GapChatInterface />}
          {currentStep === 'preview' && <MOMPreview onStartNewMOM={onStartNewMOM} />}
        </div>
      </div>
    </div>
  )
}
