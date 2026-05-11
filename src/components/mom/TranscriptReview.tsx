import { FileText, FolderOpen, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useMOMStore, buildQuestionsFromGaps } from '../../store/momStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useTranscriptStore } from '../../store/transcriptStore'
import { batchLookupGapFields, detectMOMGaps, repairTranscriptForMOM } from '../../utils/momAi'
import { pickMOMSourceFile } from '../../utils/momFileLoader'

export function TranscriptReview() {
  const transcriptText = useMOMStore(s => s.transcriptText)
  const transcriptSource = useMOMStore(s => s.transcriptSource)
  const isProcessing = useMOMStore(s => s.isProcessing)
  const processingMessage = useMOMStore(s => s.processingMessage)
  const processingError = useMOMStore(s => s.processingError)
  const setTranscript = useMOMStore(s => s.setTranscript)
  const setProcessing = useMOMStore(s => s.setProcessing)
  const setProcessingError = useMOMStore(s => s.setProcessingError)
  const completeLayerOne = useMOMStore(s => s.completeLayerOne)
  const geminiApiKey = useSettingsStore(s => s.geminiApiKey)
  const attendees = useTranscriptStore(s => s.meetingAttendees)
  const domainTerms = useTranscriptStore(s => s.meetingDomainTerms)
  const domainContext = useTranscriptStore(s => s.meetingDomainContext)
  const isFullyRepaired = useTranscriptStore(s => s.isFullyRepaired)

  const handleLoadTranscript = async () => {
    try {
      const file = await pickMOMSourceFile()
      if (file.text.trim()) setTranscript(file.text, `Loaded file: ${file.name}`)
    } catch (err) {
      if (err !== 'Open cancelled') {
        console.error('Failed to load MOM source file:', err)
        alert('Failed to load file. Supported files: TXT, PDF, DOCX.')
      }
    }
  }

  const handleProceed = async () => {
    try {
      // Skip re-repair if the transcript was already finalized after recording stopped.
      // File uploads (transcriptSource !== 'Current transcript') always go through repair.
      const skipRepair = isFullyRepaired && transcriptSource === 'Current transcript'

      let repairedTranscript = transcriptText
      if (!skipRepair) {
        setProcessing('Repairing transcript...')
        repairedTranscript = await repairTranscriptForMOM(transcriptText, {
          geminiApiKey,
          attendees,
          domainTerms,
          domainContext,
        })
      }

      setProcessing('Detecting gaps...')
      const gapAnalysis = await detectMOMGaps(repairedTranscript, geminiApiKey)

      // Run all field lookups in parallel instead of one-by-one in the chat interface.
      setProcessing('Auto-filling fields from transcript...')
      const questions = buildQuestionsFromGaps(gapAnalysis)
      const autoResolved = await batchLookupGapFields(repairedTranscript, questions, geminiApiKey)

      completeLayerOne(repairedTranscript, gapAnalysis, autoResolved)
    } catch (err) {
      console.error('MOM layer 1 failed:', err)
      setProcessingError(err instanceof Error ? err.message : String(err))
    }
  }

  if (!transcriptText.trim()) {
    return (
      <div className="flex min-h-[360px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 text-center shadow-sm">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <FileText className="h-5 w-5" />
        </div>
        <h2 className="text-base font-semibold">No transcript loaded</h2>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          Upload a transcript, previous MOM, or meeting notes file to begin MOM generation.
        </p>
        <Button className="mt-4" onClick={handleLoadTranscript}>
          <FolderOpen className="h-4 w-4" />
          Upload File
        </Button>
      </div>
    )
  }

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 className="font-semibold">Transcript Review</h2>
          <p className="text-xs text-muted-foreground">{transcriptSource || 'Current transcript'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={handleLoadTranscript} disabled={isProcessing}>
            <FolderOpen className="h-4 w-4" />
            Upload File
          </Button>
          <Button onClick={handleProceed} disabled={isProcessing}>
            {isProcessing && <Loader2 className="h-4 w-4 animate-spin" />}
            Proceed to MOM Generation
          </Button>
        </div>
      </div>
      {(isProcessing || processingError) && (
        <div className="border-b border-border bg-background px-4 py-2 text-sm">
          {isProcessing ? (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {processingMessage}
            </span>
          ) : (
            <span className="text-destructive">{processingError}</span>
          )}
        </div>
      )}
      <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap p-4 text-sm leading-6 text-foreground">
        {transcriptText}
      </pre>
    </section>
  )
}
