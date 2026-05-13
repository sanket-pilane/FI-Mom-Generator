import { toast } from 'sonner'
import { StatusBar } from '../components/StatusBar'
import { SpeakerPills } from '../components/SpeakerPills'
import { TranscriptPanel } from '../components/TranscriptPanel'
import { MeetingAiPanel } from '../components/MeetingAiPanel'
import { NotesPanel } from '../components/NotesPanel'
import { Button } from '@/components/ui/button'
import { CheckCircle2, FileText, MessageCircle, Mic, Pencil, Square } from 'lucide-react'
import { useTranscriptStore } from '../store/transcriptStore'
import { saveCurrentTranscript } from '../utils/saveTranscript'
import { useState } from 'react'
import { useLiveInsights } from '../hooks/useLiveInsights'
import { LiveInsightsWidget } from '../components/LiveInsightsWidget'

interface Props {
  onStartRecording: () => void
  onStopRecording: () => void
  onGenerateMOM: () => void
  micMuted: boolean
  onToggleMicMuted: (muted: boolean) => void | Promise<void>
  systemMuted: boolean
  onToggleSystemMuted: (muted: boolean) => void | Promise<void>
}

export default function TranscriptPage({
  onStartRecording,
  onStopRecording,
  onGenerateMOM,
  micMuted,
  onToggleMicMuted,
  systemMuted,
  onToggleSystemMuted,
}: Props) {
  const [saveMessage, setSaveMessage] = useState('')
  const [chatOpen, setChatOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const isRecording = useTranscriptStore(s => s.isRecording)
  const hasTranscriptContent = useTranscriptStore(s => s.segments.length > 0 || s.interimText.trim().length > 0)
  const noteCount = useTranscriptStore(s => s.notes.length)

  const { triggerInsight, isAnalyzing } = useLiveInsights(isRecording)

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
        toast.error('Failed to save transcript', { description: 'Check the console for details.' })
      }
    }
  }

  return (
    <div className="relative flex h-full min-w-0 flex-col bg-background">
      <StatusBar
        onStop={onStopRecording}
        onGenerateMOM={onGenerateMOM}
        micMuted={micMuted}
        onToggleMicMuted={onToggleMicMuted}
        systemMuted={systemMuted}
        onToggleSystemMuted={onToggleSystemMuted}
      />
      <SpeakerPills />
      <div className="min-h-0 flex flex-1">
        <TranscriptPanel />
      </div>
      <MeetingAiPanel open={chatOpen} onOpenChange={setChatOpen} />
      <NotesPanel open={notesOpen} onOpenChange={setNotesOpen} />
      <LiveInsightsWidget />
      <Button
        type="button"
        size="icon-lg"
        onClick={() => setChatOpen(true)}
        title="Open AI Meeting Chat"
        className="motion-safe:animate-float-gentle fixed bottom-24 right-6 z-40 h-12 w-12 rounded-full bg-violet-600 text-white shadow-lg shadow-violet-950/30 transition-transform duration-200 hover:scale-105 hover:bg-violet-500 hover:[animation-play-state:paused]"
      >
        <MessageCircle className="h-5 w-5" />
      </Button>
      <Button
        type="button"
        size="icon-lg"
        onClick={() => setNotesOpen(true)}
        title={`Notes${noteCount ? ` (${noteCount})` : ''}`}
        className="motion-safe:animate-float-gentle fixed bottom-40 right-6 z-40 h-12 w-12 rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-950/30 transition-transform duration-200 hover:scale-105 hover:bg-emerald-500 hover:[animation-play-state:paused] [animation-delay:1.5s]"
      >
        <Pencil className="h-5 w-5" />
        {noteCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white shadow-sm">
            {noteCount}
          </span>
        )}
      </Button>

      <div className="glass border-t px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)]">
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
            <Button 
              variant="outline" 
              onClick={() => triggerInsight(true)} 
              disabled={isAnalyzing || !hasTranscriptContent}
              className="w-full sm:w-auto border-violet-500/30 text-violet-600 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-900/20"
            >
              {isAnalyzing ? <span className="animate-pulse">Analyzing...</span> : 'Test AI Insights'}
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
