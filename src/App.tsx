import { useEffect, useState, useCallback, useRef } from 'react'
import { useDeepgram } from './hooks/useDeepgram'
import { useAudioCapture } from './hooks/useAudioCapture'
import { useGeminiRepair } from './hooks/useGeminiRepair'
import { useTranscriptStore } from './store/transcriptStore'
import { useSettingsStore } from './store/settingsStore'
import { useMeetingStore } from './store/meetingStore'
import { speakerMapper } from './utils/speakerMapper'
import TranscriptPage from './pages/TranscriptPage'
import SettingsPage from './pages/SettingsPage'
import MeetingsPage from './pages/MeetingsPage'
import AnalyticsPage from './pages/AnalyticsPage'
import MOMPage from './pages/MOMPage'
import GeneratedMOMsPage from './pages/GeneratedMOMsPage'
import PreMeetingBriefPage from './pages/PreMeetingBriefPage'
import MOMTemplatesPage from './pages/MOMTemplatesPage'
import { SetupModal } from './components/SetupModal'
import { MeetingDetectedBanner } from './components/MeetingDetectedBanner'
import { MeetingDetectedModal, type MeetingDetectedPayload } from './components/MeetingDetectedModal'
import { BarChart3, Bot, ClipboardList, FileText, Folder, LayoutTemplate, ListChecks, Settings, Sparkles } from 'lucide-react'
import { buildLocalSummary } from './utils/meetingAi'
import { createMeetingFileName, createMeetingTitle, formatMeetingRecord, saveMeetingFile } from './utils/meetingFiles'
import { saveMeetingToCloud } from './utils/cloudMeetings'
import { useMOMStore } from './store/momStore'
import { formatTranscriptAsTxt } from './utils/transcriptFormatter'

type View = 'transcript' | 'mom' | 'generatedMoms' | 'brief' | 'templates' | 'settings' | 'analytics' | 'meetings' | 'insights'

const navItems = [
  { id: 'transcript' as const, label: 'Transcript', icon: FileText },
  { id: 'mom' as const, label: 'MOM', icon: ClipboardList },
  { id: 'generatedMoms' as const, label: 'Generated MOMs', icon: ListChecks },
  { id: 'brief' as const, label: 'Brief', icon: Sparkles },
  { id: 'templates' as const, label: 'Templates', icon: LayoutTemplate },
  { id: 'meetings' as const, label: 'Meetings', icon: Folder },
  { id: 'analytics' as const, label: 'Analytics', icon: BarChart3 },
  { id: 'insights' as const, label: 'AI Insights', icon: Bot },
  { id: 'settings' as const, label: 'Settings', icon: Settings },
]

export default function App() {
  const [view, setView] = useState<View>('transcript')
  const [sidebarExpanded, setSidebarExpanded] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [detectedMeeting, setDetectedMeeting] = useState<{ platform: string, window_title: string } | undefined>()
  const [extensionMeeting, setExtensionMeeting] = useState<MeetingDetectedPayload | null>(null)
  const dismissedMeetingIds = useRef<Set<string>>(new Set())

  const settings = useSettingsStore()
  const { addSegment, setInterim, setRecording, clearAll, setMeetingContext } = useTranscriptStore()
  const addMeeting = useMeetingStore(s => s.addMeeting)
  const updateMeeting = useMeetingStore(s => s.updateMeeting)
  const { connect, disconnect, sendChunk, onTranscript } = useDeepgram()
  const { startCapture, stopCapture } = useAudioCapture({ onChunk: sendChunk })
  const { startRepairLoop, stopRepairLoop, finalizeRepair } = useGeminiRepair()

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark' || settings.theme === 'purple')
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

  // Restore in-memory speaker map from persisted store on app load
  useEffect(() => {
    const { speakerMap } = useTranscriptStore.getState()
    if (speakerMap.length > 0) {
      speakerMapper.restoreFromPersisted(speakerMap)
    }
  }, [])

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
          detectedLanguage: event.detectedLanguage,
          words: event.words,
        })
      } else if (event.type === 'INTERIM') {
        setInterim(event.text)
      }
    })
  }, [onTranscript, addSegment, setInterim])

  // Listen for Tauri meeting events (only in Tauri mode)
  useEffect(() => {
    let unlistenDetected: (() => void) | undefined
    let unlistenEnded: (() => void) | undefined
    let unlistenAudioError: (() => void) | undefined
    let unlistenExtension: (() => void) | undefined

    Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/event'),
    ]).then(([{ isTauri }, { listen }]) => {
      if (!isTauri()) return
      listen<{ platform: string, process_name: string, is_dedicated_app: boolean }>('meeting-detected', (e) => {
        setDetectedMeeting({ platform: e.payload.platform, window_title: e.payload.process_name })
        if (settings.autoStart && e.payload.is_dedicated_app) setSetupOpen(true)
      }).then(fn => { unlistenDetected = fn })

      listen('meeting-ended', () => {
        setDetectedMeeting(undefined)
        handleStopRecording()
      }).then(fn => { unlistenEnded = fn })

      listen<string>('audio-capture-error', (e) => {
        stopRepairLoop()
        setRecording(false)
        setInterim('')
        alert(`Audio capture failed\n\n${e.payload}`)
      }).then(fn => { unlistenAudioError = fn })

      listen<MeetingDetectedPayload>('extension-meeting-detected', (e) => {
        if (!dismissedMeetingIds.current.has(e.payload.meetingId)) {
          setExtensionMeeting(e.payload)
        }
      }).then(fn => { unlistenExtension = fn })

      // Handle cold launch via fi-mom:// deep link (app was not running when extension triggered)
      // Extension's retry alarm will POST /meeting-detected once server is up → modal shows normally
      import('@tauri-apps/plugin-deep-link').then(({ onOpenUrl }) => {
        onOpenUrl((_urls: string[]) => {
          // Window is already visible (app just launched). Meeting modal will appear
          // once the extension's retry alarm fires and hits /meeting-detected.
        })
      }).catch(() => { /* deep-link plugin unavailable in dev browser mode */ })
    })

    return () => { unlistenDetected?.(); unlistenEnded?.(); unlistenAudioError?.(); unlistenExtension?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.autoStart])

  const handleStartRecording = useCallback(async (setupData: {
    attendees: Array<{ name: string; role: string }>
    keyterms: string[]
    domainTerms: string[]
    domainContext: string
  }) => {
    clearAll()
    setMeetingContext({
      attendees: setupData.attendees,
      domainTerms: setupData.domainTerms,
      domainContext: setupData.domainContext,
    })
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
        languageMode: settings.language,
      })

      setRecording(true)
      setSetupOpen(false)
    } catch (err) {
      disconnect()
      stopRepairLoop()
      setRecording(false)
      console.error('Failed to start recording:', err)
      alert(err instanceof Error ? err.message : String(err))
      throw err
    }
  }, [settings, connect, disconnect, startCapture, startRepairLoop, stopRepairLoop, clearAll, setMeetingContext, setRecording])

  const handleStopRecording = useCallback(async () => {
    const wasRecording = useTranscriptStore.getState().isRecording

    // Always stop streams first (no new segments come in after this)
    await stopCapture()
    disconnect()
    stopRepairLoop()

    // Flip recording UI off immediately — finalize runs after with its own 'repairing' status
    setRecording(false)
    setInterim('')

    if (!wasRecording) return

    const endedAt = Date.now()
    const startedAt = useTranscriptStore.getState().meetingStartTime

    // Final AI repair pass — translates/cleans any segments the live loop didn't get to.
    // Wrapped in try/catch so a Gemini failure doesn't block meeting save.
    try {
      const transcriptState = useTranscriptStore.getState()
      await finalizeRepair({
        geminiApiKey: settings.geminiApiKey,
        domainContext: transcriptState.meetingDomainContext,
        domainTerms: transcriptState.meetingDomainTerms,
        speakerNames: transcriptState.meetingAttendees.map(a => a.name),
        languageMode: settings.language,
      })
      useTranscriptStore.getState().setFullyRepaired(true)
    } catch (err) {
      console.error('Final repair pass failed (continuing to save):', err)
    }

    // Snapshot the (now repaired) transcript and save the meeting record
    const snapshot = useTranscriptStore.getState()
    const summary = buildLocalSummary(snapshot.segments)
    const meetingRecord = {
      title: createMeetingTitle(startedAt, endedAt),
      createdAt: endedAt,
      updatedAt: endedAt,
      startedAt,
      endedAt,
      durationSeconds: startedAt ? Math.max(0, Math.round((endedAt - startedAt) / 1000)) : 0,
      fileName: createMeetingFileName(startedAt, endedAt),
      platform: detectedMeeting?.platform ?? 'Unknown',
      cloudSyncStatus: 'pending' as const,
      summary,
      segments: snapshot.segments.map(segment => ({ ...segment, words: [...segment.words] })),
      interimText: snapshot.interimText,
      speakers: Array.from(new Set(snapshot.segments.map(segment => segment.speakerName))),
    }
    const transcriptText = formatMeetingRecord({ ...meetingRecord, id: 'preview' })
    const savedMeetingId = addMeeting({ ...meetingRecord, transcriptText })

    const completeRecord = { ...meetingRecord, id: savedMeetingId, transcriptText }

    saveMeetingFile(completeRecord)
      .then(filePath => {
        if (filePath) updateMeeting(savedMeetingId, { filePath })
      })
      .catch(err => console.error('Failed to save meeting file:', err))

    window.setTimeout(() => {
      saveMeetingToCloud(completeRecord)
        .then(result => {
          if (result.status === 'synced') {
            updateMeeting(savedMeetingId, {
              cloudId: result.cloudId,
              cloudSyncedAt: Date.now(),
              cloudSyncStatus: 'synced',
              transcriptText: result.transcriptText,
              cloudSyncError: undefined,
            })
          } else {
            updateMeeting(savedMeetingId, {
              cloudSyncStatus: 'skipped',
              cloudSyncError: result.reason,
            })
          }
        })
        .catch(err => updateMeeting(savedMeetingId, {
          cloudSyncStatus: 'failed',
          cloudSyncError: err instanceof Error ? err.message : String(err),
        }))
    }, 2_000)
  }, [addMeeting, updateMeeting, stopCapture, disconnect, stopRepairLoop, finalizeRepair, setRecording, setInterim, detectedMeeting?.platform, settings.geminiApiKey, settings.language])

  const handleGenerateMOM = useCallback(() => {
    const { segments, meetingStartTime } = useTranscriptStore.getState()
    if (segments.length > 0) {
      useMOMStore.getState().setTranscript(
        formatTranscriptAsTxt(segments, meetingStartTime, settings.defaultAttendees),
        'Current transcript'
      )
    }
    setView('mom')
  }, [settings.defaultAttendees])

  return (
    <div className="flex h-screen bg-background text-foreground">
      {/* Nav sidebar */}
      <nav
        className={`border-r border-border bg-card py-4 transition-all duration-200 ${sidebarExpanded ? 'w-44' : 'w-16'}`}
        onMouseEnter={() => setSidebarExpanded(true)}
        onMouseLeave={() => setSidebarExpanded(false)}
      >
        <div className="flex flex-col gap-1 px-2">
          {navItems.map(item => {
            const Icon = item.icon
            const active = view === item.id
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                onClick={() => setView(item.id)}
                title={item.label}
                className={`flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${active
                  ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className={`overflow-hidden whitespace-nowrap transition-opacity ${sidebarExpanded ? 'opacity-100' : 'opacity-0'}`}>
                  {item.label}
                </span>
              </button>
            )
          })}
        </div>
      </nav>

      {/* Main content */}
      <main className="flex-1 overflow-hidden flex flex-col">
        <MeetingDetectedBanner platform={detectedMeeting?.platform} />

        {view === 'transcript' && (
          <TranscriptPage
            onStartRecording={() => setSetupOpen(true)}
            onStopRecording={handleStopRecording}
            onGenerateMOM={handleGenerateMOM}
          />
        )}
        {view === 'mom' && <MOMPage onStartNewMOM={() => setView('transcript')} />}
        {view === 'generatedMoms' && <GeneratedMOMsPage />}
        {view === 'brief' && <PreMeetingBriefPage />}
        {view === 'templates' && <MOMTemplatesPage />}
        {view === 'meetings' && <MeetingsPage />}
        {view === 'analytics' && <AnalyticsPage />}
        {view === 'insights' && (
          <PlaceholderPage
            title="AI Insights"
            description="Use the AI side panel in Transcript for live summary, decisions, blockers, and meeting Q&A."
          />
        )}
        {view === 'settings' && <SettingsPage />}
      </main>

      <SetupModal
        open={setupOpen}
        onOpenChange={setSetupOpen}
        onStart={handleStartRecording}
      />

      {extensionMeeting && (
        <MeetingDetectedModal
          meeting={extensionMeeting}
          onStart={() => {
            dismissedMeetingIds.current.add(extensionMeeting.meetingId)
            setSetupOpen(true)
            setExtensionMeeting(null)
          }}
          onDismiss={() => {
            dismissedMeetingIds.current.add(extensionMeeting.meetingId)
            setExtensionMeeting(null)
          }}
        />
      )}
    </div>
  )
}

function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex h-full items-center justify-center bg-background p-6">
      <div className="max-w-md rounded-lg border border-border bg-card p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}
