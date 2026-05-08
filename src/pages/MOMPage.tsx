import { useEffect } from 'react'
import { Check, ClipboardList } from 'lucide-react'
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
  review: 'Review Transcript',
  gaps: 'Fill Gaps',
  preview: 'Generate & Export',
}

interface Props {
  onStartNewMOM: () => void
}

export default function MOMPage({ onStartNewMOM }: Props) {
  const currentStep = useMOMStore(s => s.currentStep)
  const transcriptText = useMOMStore(s => s.transcriptText)
  const setTranscript = useMOMStore(s => s.setTranscript)
  const maxStepIndex = useMOMStore(s => s.maxStepIndex)
  const goToStep = useMOMStore(s => s.goToStep)
  const segments = useTranscriptStore(s => s.segments)
  const meetingStartTime = useTranscriptStore(s => s.meetingStartTime)
  const defaultAttendees = useSettingsStore(s => s.defaultAttendees)
  const selectedTemplateId = useMOMTemplateStore(s => s.selectedTemplateId)
  const setSelectedTemplateId = useMOMTemplateStore(s => s.setSelectedTemplateId)

  useEffect(() => {
    if (!transcriptText.trim() && segments.length > 0) {
      setTranscript(formatTranscriptAsTxt(segments, meetingStartTime, defaultAttendees), 'Current transcript')
    }
  }, [defaultAttendees, meetingStartTime, segments, setTranscript, transcriptText])

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="shrink-0 border-b border-border bg-card px-6 py-4">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-primary" />
          <h1 className="text-lg font-semibold">Generate MOM</h1>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {MOM_STEPS.map((step, index) => {
            const active = currentStep === step
            const unlocked = index <= maxStepIndex
            return (
              <Button
                key={step}
                variant={active ? 'default' : 'outline'}
                size="sm"
                disabled={!unlocked}
                onClick={() => goToStep(step)}
                className="gap-2"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-current text-[11px]">
                  {index < maxStepIndex ? <Check className="h-3 w-3" /> : index + 1}
                </span>
                {stepLabels[step]}
              </Button>
            )
          })}
          <select
            value={selectedTemplateId}
            onChange={event => setSelectedTemplateId(event.target.value)}
            className="h-8 rounded-lg border border-border bg-background px-2 text-sm"
            title="MOM template"
          >
            {MOM_TEMPLATES.map(template => (
              <option key={template.id} value={template.id}>{template.name}</option>
            ))}
          </select>
        </div>
      </div>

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
