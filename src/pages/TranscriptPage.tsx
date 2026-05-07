import { StatusBar } from '../components/StatusBar'
import { SpeakerPills } from '../components/SpeakerPills'
import { TranscriptPanel } from '../components/TranscriptPanel'
import { MeetingAiPanel } from '../components/MeetingAiPanel'
import { Button } from '@/components/ui/button'
import { CheckCircle2, FileText, Mic, Sparkles, Square } from 'lucide-react'
import { useTranscriptStore } from '../store/transcriptStore'
import { saveCurrentTranscript } from '../utils/saveTranscript'
import { useState } from 'react'

interface Props {
  onStartRecording: () => void
  onStopRecording: () => void
}

export default function TranscriptPage({ onStartRecording, onStopRecording }: Props) {
  const [saveMessage, setSaveMessage] = useState('')
  const [summaryRequestId, setSummaryRequestId] = useState(0)
  const isRecording = useTranscriptStore(s => s.isRecording)
  const hasTranscriptContent = useTranscriptStore(s => s.segments.length > 0 || s.interimText.trim().length > 0)

  const handleSave = async () => {
    try {
      const savedPath = await saveCurrentTranscript()
      if (savedPath) {
        setSaveMessage(`Saved: ${savedPath}`)
        setTimeout(() => setSaveMessage(''), 3500)
      }
    } catch (err) {
      if (err !== 'Save cancelled') {
        console.error('Save failed:', err)
        alert('Failed to save transcript. Check the console for details.')
      }
    }
  }

  return (
    <div className="relative flex h-full min-w-0 flex-col bg-background">
      <StatusBar onStop={onStopRecording} />
      <SpeakerPills />
      <div className="min-h-0 flex flex-1">
        <TranscriptPanel />
        <MeetingAiPanel summaryRequestId={summaryRequestId} />
      </div>
      <Button
        className="absolute bottom-20 right-5 z-20 hidden bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-lg hover:opacity-95 lg:inline-flex"
        onClick={() => setSummaryRequestId(id => id + 1)}
        disabled={!hasTranscriptContent}
      >
        <Sparkles className="h-4 w-4" />
        Generate Summary
      </Button>
      <div className="border-t border-border bg-card/95 px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.06)]">
        {saveMessage && (
          <div className="mb-2 flex items-center justify-end gap-2 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span className="max-w-full truncate">{saveMessage}</span>
          </div>
        )}
        {isRecording ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
            <Button
              variant="outline"
              onClick={handleSave}
              disabled={!hasTranscriptContent}
              title={!hasTranscriptContent ? 'Transcript text will be available to save after audio is transcribed.' : 'Save transcript'}
              className="w-full sm:w-auto"
            >
              <FileText className="w-4 h-4 mr-1.5" />
              Save Transcript
            </Button>
            <Button variant="destructive" onClick={onStopRecording} className="w-full sm:w-auto">
              <Square className="w-4 h-4 mr-1.5" />
              Stop Recording
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            {hasTranscriptContent && (
              <Button variant="outline" onClick={handleSave} className="w-full sm:w-auto">
                <FileText className="w-4 h-4 mr-1.5" />
                Save Transcript
              </Button>
            )}
            <Button className="w-full bg-gradient-to-r from-blue-600 to-violet-600 text-white hover:opacity-95 sm:flex-1" onClick={onStartRecording}>
              <Mic className="w-4 h-4 mr-1.5" />
              Create New Meeting Recording
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
