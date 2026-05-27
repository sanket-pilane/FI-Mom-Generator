import { useState } from 'react'
import { toast } from 'sonner'
import { FileText, FolderOpen, Loader2, Wand2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useMOMStore } from '../../store/momStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useTranscriptStore } from '../../store/transcriptStore'
import { useMOMArchiveStore } from '../../store/momArchiveStore'
import { useMOMTemplateStore } from '../../store/momTemplateStore'
import { repairTranscriptForMOM, streamGenerateMOM, detectMOMGaps } from '../../utils/momAi'
import { saveGeneratedMOMToCloud } from '../../utils/cloudMoms'
import { getMOMTemplate } from '../../utils/momTemplates'
import { pickMOMSourceFile } from '../../utils/momFileLoader'

export function TranscriptReview() {
  const transcriptText = useMOMStore(s => s.transcriptText)
  const originalTranscriptText = useMOMStore(s => s.originalTranscriptText)
  const transcriptSource = useMOMStore(s => s.transcriptSource)
  const isProcessing = useMOMStore(s => s.isProcessing)
  const processingMessage = useMOMStore(s => s.processingMessage)
  const processingError = useMOMStore(s => s.processingError)
  const setTranscript = useMOMStore(s => s.setTranscript)
  const setProcessing = useMOMStore(s => s.setProcessing)
  const setProcessingError = useMOMStore(s => s.setProcessingError)
  const setRepairedAndSkipGaps = useMOMStore(s => s.setRepairedAndSkipGaps)
  const setGeneratedMOM = useMOMStore(s => s.setGeneratedMOM)
  const geminiApiKey = useSettingsStore(s => s.geminiApiKey)
  const defaultAttendees = useSettingsStore(s => s.defaultAttendees)
  const attendees = useTranscriptStore(s => s.meetingAttendees)
  const domainTerms = useTranscriptStore(s => s.meetingDomainTerms)
  const domainContext = useTranscriptStore(s => s.meetingDomainContext)
  const isFullyRepaired = useTranscriptStore(s => s.isFullyRepaired)
  const segments = useTranscriptStore(s => s.segments)
  const meetingStartTime = useTranscriptStore(s => s.meetingStartTime)
  const meetingType = useTranscriptStore(s => s.meetingType)
  const addGeneratedMOM = useMOMArchiveStore(s => s.addGeneratedMOM)
  const updateGeneratedMOMRecord = useMOMArchiveStore(s => s.updateGeneratedMOMRecord)
  const selectedTemplateId = useMOMTemplateStore(s => s.selectedTemplateId)

  const [showOriginal, setShowOriginal] = useState(false)
  const [repairChanges, setRepairChanges] = useState<number | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [isResolvingSpeakers, setIsResolvingSpeakers] = useState(false)
  const [streamingMessage, setStreamingMessage] = useState('')


  const busy = isProcessing || isGenerating
  const hasRepairDiff = !!(originalTranscriptText && originalTranscriptText !== transcriptText)
  const displayText = showOriginal ? originalTranscriptText : transcriptText

  const handleResolveSpeakers = async () => {
    if (isResolvingSpeakers || busy) return
    setIsResolvingSpeakers(true)
    try {
      const { resolveSpeakersViaLLM } = await import('../../utils/meetingAi')
      
      // If we have active segments, resolve them
      if (transcriptSource === 'Current transcript' && segments.length > 0) {
        const mapping = await resolveSpeakersViaLLM(segments, attendees)
        
        if (Object.keys(mapping).length === 0) {
          toast.info('No speakers could be resolved', { description: 'Gemini did not find any clear naming clues.' })
          return
        }

        // Apply mapping to store segments
        const updateSegment = useTranscriptStore.getState().updateSegment
        let updatedCount = 0
        
        const updatedSegments = segments.map(s => {
          const matchedName = Object.entries(mapping).find(
            ([speakerId]) => s.speakerName.toLowerCase() === speakerId.toLowerCase()
          )?.[1]
          
          if (matchedName) {
            updateSegment(s.id, { speakerName: matchedName })
            updatedCount++
            return { ...s, speakerName: matchedName }
          }
          return s
        })

        if (updatedCount > 0) {
          // Re-generate and set the transcript text in the MOM store
          const { formatTranscriptAsTxt } = await import('../../utils/transcriptFormatter')
          const updatedTxt = formatTranscriptAsTxt(updatedSegments, meetingStartTime, defaultAttendees)
          setTranscript(updatedTxt, 'Current transcript')
          toast.success('Speakers resolved successfully', { description: `Mapped ${Object.keys(mapping).length} speaker identities.` })
        } else {
          toast.info('No speaker labels matched', { description: 'Clues were found but did not match current speaker labels.' })
        }
      } else {
        // Fallback for loaded text files
        const lines = transcriptText.split('\n').filter(Boolean)
        const dummySegments = lines.map((line, idx) => {
          const match = line.match(/^(?:\[.*?\]\s*)?([^:]+?)\s*:\s*(.*)$/)
          const speakerName = match ? match[1].trim() : 'Unknown'
          const text = match ? match[2].trim() : line
          return {
            id: `dummy-${idx}`,
            timestamp: Date.now(),
            speakerName,
            text,
            isRepaired: false,
            isManuallyEdited: false,
            originalText: text
          }
        })
        const mapping = await resolveSpeakersViaLLM(dummySegments, attendees)
        if (Object.keys(mapping).length === 0) {
          toast.info('No speakers could be resolved', { description: 'Gemini did not find any clear naming clues.' })
          return
        }

        let updatedText = transcriptText
        let updatedCount = 0
        Object.entries(mapping).forEach(([speakerId, resolvedName]) => {
          const regex = new RegExp(`(^|\\n)(?:\\[.*?\\]\\s*)?(${escapeRegExp(speakerId)})(\\s*:)`, 'gi')
          updatedText = updatedText.replace(regex, (_match, p1, _p2, p3) => {
            updatedCount++
            return `${p1}${resolvedName}${p3}`
          })
        })
        
        if (updatedCount > 0) {
          setTranscript(updatedText, transcriptSource)
          toast.success('Speakers resolved successfully', { description: `Mapped ${Object.keys(mapping).length} speaker identities.` })
        } else {
          toast.info('No speaker labels matched', { description: 'Clues were found but did not match any speaker labels in text.' })
        }
      }
    } catch (err) {
      console.error('Failed to resolve speakers:', err)
      toast.error('Speaker resolution failed', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setIsResolvingSpeakers(false)
    }
  }

  const escapeRegExp = (val: string) => {
    return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  const handleLoadTranscript = async () => {
    try {
      const file = await pickMOMSourceFile()
      if (file.text.trim()) {
        setTranscript(file.text, `Loaded file: ${file.name}`)
        setRepairChanges(null)
        setShowOriginal(false)
      }
    } catch (err) {
      if (err !== 'Open cancelled') {
        console.error('Failed to load MOM source file:', err)
        toast.error('Failed to load file', { description: 'Supported files: TXT, PDF, DOCX.' })
      }
    }
  }

  const handleGenerateMOM = async () => {
    try {
      const quality = evaluateTranscriptQuality(transcriptText)
      if (!quality.valid) {
        setProcessingError(quality.reason || 'Transcript quality too low.')
        return
      }

      const meetingDurationMinutes = (
        transcriptSource === 'Current transcript' &&
        segments.length > 0 &&
        meetingStartTime != null
      )
        ? Math.max(1, Math.round((segments[segments.length - 1].timestamp - meetingStartTime) / 60000))
        : undefined

      const skipRepair = isFullyRepaired && transcriptSource === 'Current transcript'
      let repairedTranscript = transcriptText

      if (!skipRepair) {
        setProcessing('Repairing transcript...')
        repairedTranscript = await repairTranscriptForMOM(
          transcriptText,
          { attendees, domainTerms, domainContext },
          msg => setProcessing(msg),
        )
        setRepairChanges(countWordDiff(transcriptText, repairedTranscript))
        setShowOriginal(false)
      }

      setProcessing('Analyzing meeting metadata...')
      const gapAnalysis = await detectMOMGaps(repairedTranscript, '')
      const mergedAttendees = attendees.length > 0 ? attendees : gapAnalysis.attendees

      setRepairedAndSkipGaps(repairedTranscript, gapAnalysis)
      setIsGenerating(true)

      const mom = await streamGenerateMOM(
        {
          meetingTitle: gapAnalysis.meetingTitle || '',
          meetingDate: gapAnalysis.meetingDate || '',
          meetingTime: gapAnalysis.meetingTime || '',
          mode: gapAnalysis.mode || '',
          meetingRecording: gapAnalysis.meetingRecording || '',
          attendees: mergedAttendees,
          agenda: gapAnalysis.agenda,
          transcript: repairedTranscript,
          userAnswers: [],
          meetingDurationMinutes,
          meetingType,
          template: getMOMTemplate(selectedTemplateId),
        },
        geminiApiKey,
        msg => setStreamingMessage(msg),
      )

      setIsGenerating(false)
      setStreamingMessage('')

      const record = addGeneratedMOM(mom)
      saveGeneratedMOMToCloud(record)
        .then(result => {
          if (result.status === 'synced') {
            updateGeneratedMOMRecord(record.id, { cloudId: result.cloudId, cloudSyncStatus: 'synced', cloudSyncError: undefined })
          } else {
            updateGeneratedMOMRecord(record.id, { cloudSyncStatus: 'skipped', cloudSyncError: result.reason })
          }
        })
        .catch(err => updateGeneratedMOMRecord(record.id, {
          cloudSyncStatus: 'failed',
          cloudSyncError: err instanceof Error ? err.message : String(err),
        }))

      setGeneratedMOM(mom)
    } catch (err) {
      setIsGenerating(false)
      setStreamingMessage('')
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
          <Button variant="outline" onClick={handleLoadTranscript} disabled={busy}>
            <FolderOpen className="h-4 w-4" />
            Upload File
          </Button>
          <Button variant="outline" onClick={handleResolveSpeakers} disabled={busy || isResolvingSpeakers}>
            {isResolvingSpeakers ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Users className="h-4 w-4" />
            )}
            Resolve Speakers with AI
          </Button>
          <Button onClick={handleGenerateMOM} disabled={busy}>
            {busy && !streamingMessage ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4" />
            )}
            Generate MOM
          </Button>
        </div>
      </div>

      {/* Status bar: repair → generation progress or error */}
      {(busy || processingError) && (
        <div className="border-b border-border bg-background px-4 py-2 text-sm">
          {isProcessing ? (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {processingMessage}
            </span>
          ) : isGenerating ? (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {streamingMessage || 'Generating MOM...'}
            </span>
          ) : processingError ? (
            <span className="text-destructive">{processingError}</span>
          ) : null}
        </div>
      )}

      {/* Repair diff banner */}
      {hasRepairDiff && (
        <div className="flex items-center justify-between border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs">
          <span className="text-emerald-700 dark:text-emerald-400">
            {repairChanges !== null
              ? `AI corrected ~${repairChanges} word${repairChanges !== 1 ? 's' : ''}`
              : 'AI repaired transcript'
            } — showing {showOriginal ? 'original' : 'repaired'} version
          </span>
          <button
            onClick={() => setShowOriginal(v => !v)}
            className="rounded px-2 py-0.5 text-muted-foreground hover:bg-muted/80"
          >
            {showOriginal ? 'Show repaired ↑' : 'Show original ↓'}
          </button>
        </div>
      )}

      <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap p-4 text-sm leading-6 text-foreground">
        {displayText}
      </pre>
    </section>
  )
}

function countWordDiff(original: string, repaired: string): number {
  if (original === repaired) return 0
  const origMap = new Map<string, number>()
  for (const w of original.split(/\s+/).filter(Boolean)) {
    origMap.set(w, (origMap.get(w) ?? 0) + 1)
  }
  let changed = 0
  for (const w of repaired.split(/\s+/).filter(Boolean)) {
    const count = origMap.get(w) ?? 0
    if (count === 0) changed++
    else origMap.set(w, count - 1)
  }
  return changed
}

function evaluateTranscriptQuality(text: string): { valid: boolean; reason?: string } {
  const words = text.split(/\s+/).filter(Boolean)
  const wordCount = words.length
  
  if (wordCount < 30) {
    return { valid: false, reason: `Transcript is too short (${wordCount} words). Minimum 30 words required. Generation aborted to save AI tokens.` }
  }

  let inaudibleCount = 0
  for (const word of words) {
    const w = word.toLowerCase()
    if (w.includes('[inaudible]') || w.includes('[speaker unknown]') || w === 'inaudible') {
      inaudibleCount++
    }
  }

  const inaudibleRatio = inaudibleCount / wordCount
  if (inaudibleRatio > 0.2) {
    return { valid: false, reason: `Transcript contains too much inaudible audio (${Math.round(inaudibleRatio * 100)}%). Generation aborted to save AI tokens.` }
  }

  return { valid: true }
}
