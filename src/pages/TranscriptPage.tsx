import { toast } from 'sonner'
import { StatusBar } from '../components/StatusBar'
import { SpeakerPills } from '../components/SpeakerPills'
import { TranscriptPanel } from '../components/TranscriptPanel'
import { MeetingAiPanel } from '../components/MeetingAiPanel'
import { NotesPanel } from '../components/NotesPanel'
import { BAAssistantPanel } from '../components/BAAssistantPanel'
import { MeetingAssistantPanel } from '../components/MeetingAssistantPanel'
import { Button } from '@/components/ui/button'
import { CheckCircle2, FileText, MessageCircle, Mic, Pencil, Square, Loader2, Trash2 } from 'lucide-react'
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
  const meetingType = useTranscriptStore(s => s.meetingType)
  const showBAPanel = meetingType === 'requirement_gathering'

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

  const clearAll = useTranscriptStore(s => s.clearAll)
  const handleClear = () => {
    if (confirm("Are you sure you want to clear the current live transcript? This will delete all unsaved segments and notes.")) {
      clearAll()
      toast.success("Transcript cleared successfully")
    }
  }

  return (
    <div className="relative flex h-full min-w-0 flex-col">
      <StatusBar
        onStop={onStopRecording}
        onGenerateMOM={onGenerateMOM}
        micMuted={micMuted}
        onToggleMicMuted={onToggleMicMuted}
        systemMuted={systemMuted}
        onToggleSystemMuted={onToggleSystemMuted}
      />
      <SpeakerPills />
      <div className="min-h-0 flex flex-1 gap-0 overflow-hidden">
        <TranscriptPanel />
        {showBAPanel && <BAAssistantPanel />}
        {(meetingType === 'sprint_review' || meetingType === 'client_review') && (
          <MeetingAssistantPanel meetingType={meetingType} />
        )}
      </div>
      <MeetingAiPanel open={chatOpen} onOpenChange={setChatOpen} />
      <NotesPanel open={notesOpen} onOpenChange={setNotesOpen} />
      <LiveInsightsWidget />
      <Button
        type="button"
        size="icon-lg"
        onClick={() => setChatOpen(true)}
        title="Open AI Meeting Chat"
        className="floating-action motion-safe:animate-float-gentle fixed bottom-24 right-6 z-40 h-12 w-12 rounded-full border border-primary/30 bg-[linear-gradient(180deg,rgba(139,92,246,0.96),rgba(124,58,237,0.9))] text-white transition-transform duration-200 hover:scale-[1.03] hover:[animation-play-state:paused]"
      >
        <MessageCircle className="h-5 w-5" />
      </Button>
      <Button
        type="button"
        size="icon-lg"
        onClick={() => setNotesOpen(true)}
        title={`Notes${noteCount ? ` (${noteCount})` : ''}`}
        className="floating-action motion-safe:animate-float-gentle fixed bottom-40 right-6 z-40 h-12 w-12 rounded-full border border-secondary/40 bg-[linear-gradient(180deg,rgba(13,148,136,0.96),rgba(15,118,110,0.9))] text-white transition-transform duration-200 hover:scale-[1.03] hover:[animation-play-state:paused] [animation-delay:1.5s]"
      >
        <Pencil className="h-5 w-5" />
        {noteCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white shadow-sm">
            {noteCount}
          </span>
        )}
      </Button>

      <div className="glass z-10 shrink-0 rounded-none border-t border-border/50 px-4 py-4 sm:px-6 sm:py-5 overflow-hidden">
        {saveMessage && (
          <div className="mb-4 flex items-center justify-end gap-2 text-xs font-medium text-emerald-500 motion-safe:animate-in motion-safe:fade-in">
            <CheckCircle2 className="h-4 w-4" />
            <span className="max-w-full truncate">{saveMessage}</span>
          </div>
        )}
        {isRecording ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
            <div className="min-w-0 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Capture running.</span> Save transcript, test insights, or stop when meeting ends.
            </div>
            <div className="flex min-w-0 flex-wrap items-stretch gap-2.5 sm:justify-end">
            <Button
              variant="outline"
              onClick={handleSave}
              disabled={!hasTranscriptContent}
              title={!hasTranscriptContent ? 'Transcript text will be available to save after audio is transcribed.' : 'Save transcript'}
              className="min-h-10 flex-1 sm:flex-none shadow-hover-lift"
            >
              <FileText className="w-4 h-4 mr-2" />
              Save Transcript
            </Button>
            <Button 
              variant="outline" 
              onClick={() => triggerInsight(true)} 
              disabled={isAnalyzing || !hasTranscriptContent}
              className="min-h-10 flex-1 sm:flex-none border-secondary/50 bg-secondary/15 text-secondary-foreground hover:bg-secondary/26 shadow-hover-lift"
            >
              {isAnalyzing ? <span className="animate-pulse flex items-center gap-2"><Loader2 className="h-3 w-3 animate-spin"/> Analyzing...</span> : 'Test AI Insights'}
            </Button>
            <Button variant="destructive" onClick={onStopRecording} className="min-h-10 flex-1 sm:flex-none shadow-hover-lift shadow-red-500/20">
              <Square className="w-4 h-4 mr-2 fill-current" />
              Stop Recording
            </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
            <div className="min-w-0 text-sm text-muted-foreground">
              Start new recording with attendee context for cleaner transcript grouping and AI output.
            </div>
            <div className="flex min-w-0 flex-wrap items-stretch gap-2.5 sm:justify-end">
            {hasTranscriptContent && (
              <>
                <Button variant="outline" onClick={handleSave} className="min-h-10 flex-1 sm:flex-none shadow-hover-lift">
                  <FileText className="w-4 h-4 mr-2" />
                  Save Transcript
                </Button>
                <Button
                  variant="outline"
                  onClick={handleClear}
                  className="min-h-10 flex-1 sm:flex-none border-red-500/20 bg-red-500/10 text-red-500 hover:bg-red-500/20 hover:text-red-500 shadow-hover-lift"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Clear Transcript
                </Button>
              </>
            )}
            <Button className="min-h-11 min-w-0 flex-1 text-base shadow-soft shadow-hover-lift shadow-primary/30 sm:min-w-[17rem] sm:flex-none" onClick={onStartRecording}>
              <Mic className="w-5 h-5 mr-2" />
              Create New Meeting Recording
            </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
