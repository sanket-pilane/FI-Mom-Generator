import { StatusBar } from '../components/StatusBar'
import { SpeakerPills } from '../components/SpeakerPills'
import { TranscriptPanel } from '../components/TranscriptPanel'
import { MeetingAiPanel } from '../components/MeetingAiPanel'
import { Button } from '@/components/ui/button'
import { CheckCircle2, FileText, MessageCircle, Mic, Square } from 'lucide-react'
import { useTranscriptStore } from '../store/transcriptStore'
import { saveCurrentTranscript } from '../utils/saveTranscript'
import { useState } from 'react'

interface Props {
  onStartRecording: () => void
  onStopRecording: () => void
  onGenerateMOM: () => void
}

export default function TranscriptPage({ onStartRecording, onStopRecording, onGenerateMOM }: Props) {
  const [saveMessage, setSaveMessage] = useState('')
  const [chatOpen, setChatOpen] = useState(false)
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
      <StatusBar onStop={onStopRecording} onGenerateMOM={onGenerateMOM} />
      <SpeakerPills />
      <div className="min-h-0 flex flex-1">
        <TranscriptPanel />
      </div>
      <MeetingAiPanel open={chatOpen} onOpenChange={setChatOpen} />
      <Button
        type="button"
        size="icon-lg"
        onClick={() => setChatOpen(true)}
        title="Open AI Meeting Chat"
        className="fixed bottom-24 right-6 z-40 h-12 w-12 rounded-full bg-violet-600 text-white shadow-lg shadow-violet-950/30 hover:bg-violet-500"
      >
        <MessageCircle className="h-5 w-5" />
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
