import { useEffect, useState, useCallback } from 'react'
import { useDeepgram } from './hooks/useDeepgram'
import { useAudioCapture } from './hooks/useAudioCapture'
import { useGeminiRepair } from './hooks/useGeminiRepair'
import { useTranscriptStore } from './store/transcriptStore'
import { useSettingsStore } from './store/settingsStore'
import { speakerMapper } from './utils/speakerMapper'
import TranscriptPage from './pages/TranscriptPage'
import SettingsPage from './pages/SettingsPage'
import { SetupModal } from './components/SetupModal'
import { MeetingDetectedBanner } from './components/MeetingDetectedBanner'
import { FileText, Settings } from 'lucide-react'

type View = 'transcript' | 'settings'

export default function App() {
  const [view, setView] = useState<View>('transcript')
  const [setupOpen, setSetupOpen] = useState(false)
  const [detectedPlatform, setDetectedPlatform] = useState<string | undefined>()

  const settings = useSettingsStore()
  const { addSegment, setInterim, setRecording, clearAll } = useTranscriptStore()
  const { connect, disconnect, sendChunk, onTranscript } = useDeepgram()
  const { startCapture, stopCapture } = useAudioCapture({ onChunk: sendChunk })
  const { startRepairLoop, stopRepairLoop } = useGeminiRepair()

  // Register transcript callback once
  useEffect(() => {
    onTranscript((event) => {
      if (event.type === 'FINAL' && event.text.trim()) {
        addSegment({
          speakerId: event.speakerId,
          speakerName: speakerMapper.resolve(event.speakerId),
          speakerColor: speakerMapper.getSpeakerColor(event.speakerId),
          text: event.text,
          confidence: event.confidence,
          lowConfidence: event.lowConfidence,
          timestamp: Date.now(),
          start: event.start,
          duration: event.duration,
          words: event.words,
        })
      } else if (event.type === 'INTERIM') {
        setInterim(event.text)
      }
    })
  }, [onTranscript, addSegment, setInterim])

  // Listen for Tauri meeting events (only in Tauri mode)
  useEffect(() => {
    if (!('__TAURI__' in window)) return
    let unlistenDetected: (() => void) | undefined
    let unlistenEnded: (() => void) | undefined

    import('@tauri-apps/api/event').then(({ listen }) => {
      listen<{ platform: string }>('meeting-detected', (e) => {
        setDetectedPlatform(e.payload?.platform ?? 'Meeting')
        if (settings.autoStart) setSetupOpen(true)
      }).then(fn => { unlistenDetected = fn })

      listen('meeting-ended', () => {
        setDetectedPlatform(undefined)
        handleStopRecording()
      }).then(fn => { unlistenEnded = fn })
    })

    return () => { unlistenDetected?.(); unlistenEnded?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.autoStart])

  const handleStartRecording = useCallback(async (setupData: {
    attendees: Array<{ name: string; role: string }>
    keyterms: string[]
    domainTerms: string[]
    domainContext: string
  }) => {
    clearAll()
    speakerMapper.init(setupData.attendees.map((a, i) => ({ id: i, name: a.name, role: a.role })))

    try {
      await connect({
        apiKey: settings.deepgramApiKey,
        keyterms: setupData.keyterms,
        language: settings.language,
        confidenceThreshold: settings.confidenceThreshold,
      })

      await startCapture()

      startRepairLoop({
        geminiApiKey: settings.geminiApiKey,
        domainContext: setupData.domainContext,
        domainTerms: setupData.domainTerms,
        speakerNames: setupData.attendees.map(a => a.name),
      })

      setRecording(true)
      setSetupOpen(false)
    } catch (err) {
      disconnect()
      stopRepairLoop()
      setRecording(false)
      console.error('Failed to start recording:', err)
      throw err
    }
  }, [settings, connect, disconnect, startCapture, startRepairLoop, stopRepairLoop, clearAll, setRecording])

  const handleStopRecording = useCallback(async () => {
    await stopCapture()
    disconnect()
    stopRepairLoop()
    setRecording(false)
    setInterim('')
  }, [stopCapture, disconnect, stopRepairLoop, setRecording, setInterim])

  return (
    <div className="flex h-screen bg-background text-foreground">
      {/* Nav sidebar */}
      <nav className="w-16 border-r border-slate-200 flex flex-col items-center py-4 gap-3 bg-white">
        <button
          id="nav-transcript"
          onClick={() => setView('transcript')}
          title="Transcript"
          className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${view === 'transcript' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
        >
          <FileText className="h-4 w-4" />
        </button>
        <button
          id="nav-settings"
          onClick={() => setView('settings')}
          title="Settings"
          className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${view === 'settings' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
        >
          <Settings className="h-4 w-4" />
        </button>
      </nav>

      {/* Main content */}
      <main className="flex-1 overflow-hidden flex flex-col">
        <MeetingDetectedBanner platform={detectedPlatform} />
        {view === 'transcript' && (
          <TranscriptPage
            onStartRecording={() => setSetupOpen(true)}
            onStopRecording={handleStopRecording}
          />
        )}
        {view === 'settings' && <SettingsPage />}
      </main>

      <SetupModal
        open={setupOpen}
        onOpenChange={setSetupOpen}
        onStart={handleStartRecording}
      />
    </div>
  )
}
