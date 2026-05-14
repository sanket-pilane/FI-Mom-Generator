import { useEffect, useState, useCallback, useRef, lazy, Suspense } from 'react'
import { toast } from 'sonner'
import { useDeepgram } from './hooks/useDeepgram'
import { useAudioCapture } from './hooks/useAudioCapture'
import { useGeminiRepair } from './hooks/useGeminiRepair'
import { useTranscriptStore } from './store/transcriptStore'
import { useSettingsStore } from './store/settingsStore'
import { useMeetingStore } from './store/meetingStore'
import { speakerMapper } from './utils/speakerMapper'
import TranscriptPage from './pages/TranscriptPage'
// Lazy-loaded routes — reduce initial bundle. Each chunk loads on first nav.
const SettingsPage       = lazy(() => import('./pages/SettingsPage'))
const MeetingsPage       = lazy(() => import('./pages/MeetingsPage'))
const AnalyticsPage      = lazy(() => import('./pages/AnalyticsPage'))
const MOMPage            = lazy(() => import('./pages/MOMPage'))
const GeneratedMOMsPage  = lazy(() => import('./pages/GeneratedMOMsPage'))
const PreMeetingBriefPage = lazy(() => import('./pages/PreMeetingBriefPage'))
const MOMTemplatesPage   = lazy(() => import('./pages/MOMTemplatesPage'))
const TasksPage          = lazy(() => import('./pages/TasksPage'))
import { SetupModal } from './components/SetupModal'
import { MeetingDetectedBanner } from './components/MeetingDetectedBanner'
import { MeetingDetectedModal, type MeetingDetectedPayload } from './components/MeetingDetectedModal'
import { BarChart3, Bot, ClipboardList, FileText, Folder, LayoutTemplate, ListChecks, ListTodo, Settings, Sparkles } from 'lucide-react'
import { buildLocalSummary } from './utils/meetingAi'
import { createMeetingFileName, createMeetingTitle, formatMeetingRecord, saveMeetingFile } from './utils/meetingFiles'
import { saveMeetingToCloud } from './utils/cloudMeetings'
import { useMOMStore } from './store/momStore'
import { useTaskStore } from './store/taskStore'
import { formatTranscriptAsTxt } from './utils/transcriptFormatter'
import { useTaskNotifications } from './hooks/useTaskNotifications'

type View = 'transcript' | 'mom' | 'generatedMoms' | 'brief' | 'templates' | 'tasks' | 'settings' | 'analytics' | 'meetings' | 'insights'

interface ActiveSpeakerPayload {
  platform: string
  meetingUrl: string
  meetingId: string | null
  speakerName: string
  detectedAt: string
  tabId: number | null
}

interface AiChatRequestEvent {
  requestId: string
  prompt: string
  meetingId: string | null
  useTranscriptContext: boolean
}

interface MeetingNoteEvent {
  platform: string | null
  meetingId: string | null
  text: string
  timestamp: number | null
}

const navItems = [
  { id: 'transcript' as const, label: 'Transcript', icon: FileText },
  { id: 'mom' as const, label: 'MOM', icon: ClipboardList },
  { id: 'generatedMoms' as const, label: 'Generated MOMs', icon: ListChecks },
  { id: 'brief' as const, label: 'Brief', icon: Sparkles },
  { id: 'templates' as const, label: 'Templates', icon: LayoutTemplate },
  { id: 'tasks' as const, label: 'Tasks', icon: ListTodo },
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
  const [extensionAttendees, setExtensionAttendees] = useState<Array<{ name: string; role: string }>>([])
  const [micMuted, setMicMuted] = useState(false)
  const [systemMuted, setSystemMuted] = useState(false)
  const dismissedMeetingIds = useRef<Set<string>>(new Set())
  const activeSpeakerRef = useRef<{ name: string; receivedAt: number } | null>(null)

  const settings = useSettingsStore()
  const { addSegment, setInterim, setRecording, clearAll, setMeetingContext } = useTranscriptStore()
  const isRecording = useTranscriptStore(s => s.isRecording)
  const addMeeting = useMeetingStore(s => s.addMeeting)
  const updateMeeting = useMeetingStore(s => s.updateMeeting)
  const { connect, disconnect, sendChunk, onTranscript } = useDeepgram()
  const { startCapture, stopCapture, toggleMicMute, toggleSystemMute } = useAudioCapture({ onChunk: sendChunk })
  const { startRepairLoop, stopRepairLoop, finalizeRepair } = useGeminiRepair()

  useTaskNotifications()

  useEffect(() => {
    // Run background cleanups
    useTaskStore.getState().cleanupOldTasks()
  }, [])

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
        const knownNames = useTranscriptStore.getState().meetingAttendees.map(attendee => attendee.name)
        speakerMapper.scanContextForNames(event.text, knownNames, event.speakerId)

        const activeSpeaker = activeSpeakerRef.current
        if (activeSpeaker && Date.now() - activeSpeaker.receivedAt < 4500) {
          speakerMapper.assignName(event.speakerId, activeSpeaker.name)
        }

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
    let unlistenActiveSpeaker: (() => void) | undefined
    let unlistenAiChat: (() => void) | undefined
    let unlistenNote: (() => void) | undefined

    Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/event'),
    ]).then(([{ isTauri, invoke }, { listen }]) => {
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
        setMicMuted(false)
        setSystemMuted(false)
        activeSpeakerRef.current = null
        toast.error('Audio capture failed', { description: e.payload })
      }).then(fn => { unlistenAudioError = fn })

      listen<MeetingDetectedPayload>('extension-meeting-detected', (e) => {
        const dismissed = dismissedMeetingIds.current.has(e.payload.meetingId)
        const members = e.payload.members ?? []
        const cleaned = sanitizeExtensionAttendees(members)
        if (cleaned.length > 0) {
          setExtensionAttendees(cleaned)
          if (!dismissed && settings.autoStart) setSetupOpen(true)
        }
        if (!dismissed) {
          setExtensionMeeting(e.payload)
        }
      }).then(fn => { unlistenExtension = fn })

      listen<ActiveSpeakerPayload>('extension-active-speaker', (e) => {
        const name = normalizeActiveSpeakerName(e.payload.speakerName)
        if (!name) return
        activeSpeakerRef.current = { name, receivedAt: Date.now() }
      }).then(fn => { unlistenActiveSpeaker = fn })

      listen<AiChatRequestEvent>('extension-ai-chat-request', async (e) => {
        const { requestId, prompt, useTranscriptContext } = e.payload
        try {
          const answer = await handleExtensionAiChat(prompt, useTranscriptContext)
          await invoke('complete_ai_chat', { requestId, answer, error: null })
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          await invoke('complete_ai_chat', { requestId, answer: null, error: message }).catch(() => {})
        }
      }).then(fn => { unlistenAiChat = fn })

      listen<MeetingNoteEvent>('extension-meeting-note', (e) => {
        const text = (e.payload.text ?? '').trim()
        if (!text) return
        useTranscriptStore.getState().addNote(text, 'extension')
      }).then(fn => { unlistenNote = fn })

      // Handle cold launch via fi-mom:// deep link (app was not running when extension triggered)
      // Extension's retry alarm will POST /meeting-detected once server is up → modal shows normally
      import('@tauri-apps/plugin-deep-link').then(({ onOpenUrl }) => {
        onOpenUrl((_urls: string[]) => {
          // Window is already visible (app just launched). Meeting modal will appear
          // once the extension's retry alarm fires and hits /meeting-detected.
        })
      }).catch(() => { /* deep-link plugin unavailable in dev browser mode */ })
    })

    return () => { unlistenDetected?.(); unlistenEnded?.(); unlistenAudioError?.(); unlistenExtension?.(); unlistenActiveSpeaker?.(); unlistenAiChat?.(); unlistenNote?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.autoStart])

  const handleStartRecording = useCallback(async (setupData: {
    attendees: Array<{ name: string; role: string }>
    keyterms: string[]
    domainTerms: string[]
    domainContext: string
  }) => {
    clearAll()
    activeSpeakerRef.current = null
    setExtensionAttendees([])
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
      setMicMuted(false)
      setSystemMuted(false)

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
      setMicMuted(false)
      setSystemMuted(false)
      activeSpeakerRef.current = null
      console.error('Failed to start recording:', err)
      toast.error('Failed to start recording', { description: err instanceof Error ? err.message : String(err) })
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
    setMicMuted(false)
    setSystemMuted(false)
    activeSpeakerRef.current = null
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
      notes: snapshot.notes.map(n => ({ ...n })),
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

  const handleToggleMicMuted = useCallback(async (muted: boolean) => {
    try {
      await toggleMicMute(muted)
      setMicMuted(muted)
    } catch (err) {
      console.error('Failed to toggle microphone mute:', err)
      toast.error('Microphone mute failed', { description: err instanceof Error ? err.message : String(err) })
    }
  }, [toggleMicMute])

  const handleToggleSystemMuted = useCallback(async (muted: boolean) => {
    try {
      await toggleSystemMute(muted)
      setSystemMuted(muted)
    } catch (err) {
      console.error('Failed to toggle system audio mute:', err)
      toast.error('System audio mute failed', { description: err instanceof Error ? err.message : String(err) })
    }
  }, [toggleSystemMute])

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
    <div className={`relative flex h-screen overflow-hidden bg-background text-foreground transition-shadow duration-300 ${isRecording ? 'shadow-[inset_0_0_0_2px_rgba(239,68,68,0.45)]' : ''}`}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(139,92,246,0.12),transparent_28%),radial-gradient(circle_at_top_right,rgba(45,212,191,0.08),transparent_24%)]" />
      <nav
        className={`glass relative z-20 flex flex-col border-r border-sidebar-border/70 py-4 transition-all duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${sidebarExpanded ? 'w-60 shadow-soft' : 'w-16'}`}
        onMouseEnter={() => setSidebarExpanded(true)}
        onMouseLeave={() => setSidebarExpanded(false)}
      >
        <div className={`mb-4 transition-all duration-300 ${sidebarExpanded ? 'px-3' : 'px-2.5'}`}>
          <div className={`flex items-center gap-3 rounded-2xl border border-white/6 bg-white/[0.03] px-3 py-3 transition-all duration-300 ${sidebarExpanded ? '' : 'justify-center px-0'}`}>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,rgba(139,92,246,0.95),rgba(45,212,191,0.82))] text-white shadow-[0_18px_30px_-18px_rgba(15,23,42,0.9)]">
              <FileText className="h-5 w-5" />
            </div>
            <div className={`min-w-0 overflow-hidden transition-all duration-300 ${sidebarExpanded ? 'max-w-[9rem] opacity-100' : 'max-w-0 opacity-0'}`}>
              <div className="truncate text-sm font-semibold tracking-[-0.02em] text-foreground">FI MOM</div>
              <div className="truncate text-[11px] text-muted-foreground">Meeting intelligence</div>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 px-2.5">
          {navItems.map(item => {
            const Icon = item.icon
            const active = view === item.id
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                onClick={() => setView(item.id)}
                title={sidebarExpanded ? undefined : item.label}
                className={`group relative flex h-11 w-full items-center overflow-hidden rounded-2xl text-sm font-medium transition-all duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${sidebarExpanded ? 'gap-3 px-3 justify-start' : 'justify-center px-0'} ${active
                  ? sidebarExpanded
                    ? 'animate-nav-active-glow border border-primary/20 bg-primary/12 text-foreground shadow-[0_18px_34px_-26px_rgba(139,92,246,0.8)]'
                    : 'border border-transparent bg-transparent text-foreground shadow-none'
                  : 'border border-transparent text-muted-foreground hover:border-white/6 hover:bg-white/[0.03] hover:text-foreground'
                  }`}
              >
                {active && sidebarExpanded && (
                  <div className="absolute inset-y-1 left-1 w-1 rounded-full bg-[linear-gradient(180deg,rgba(139,92,246,1),rgba(45,212,191,0.7))]" />
                )}
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-all duration-300 ${active
                  ? sidebarExpanded
                    ? 'bg-primary/16 text-primary'
                    : 'border border-primary/25 bg-primary/14 text-primary shadow-[0_16px_28px_-22px_rgba(139,92,246,0.82)]'
                  : 'bg-transparent text-muted-foreground group-hover:text-foreground'
                  }`}>
                  <Icon className={`transition-all duration-300 ${active ? 'h-[1.125rem] w-[1.125rem] scale-110' : 'h-[1.05rem] w-[1.05rem]'}`} />
                </span>
                <span className={`overflow-hidden whitespace-nowrap transition-all duration-300 ${sidebarExpanded ? 'ml-1 w-auto opacity-100' : 'w-0 opacity-0'}`}>
                  {item.label}
                </span>
              </button>
            )
          })}
        </div>
      </nav>

      {/* Main content */}
      <main className="page-shell relative z-10 flex flex-1 flex-col overflow-hidden">
        <MeetingDetectedBanner platform={detectedMeeting?.platform} />

        {view === 'transcript' ? (
          <TranscriptPage
            onStartRecording={() => setSetupOpen(true)}
            onStopRecording={handleStopRecording}
            onGenerateMOM={handleGenerateMOM}
            micMuted={micMuted}
            onToggleMicMuted={handleToggleMicMuted}
            systemMuted={systemMuted}
            onToggleSystemMuted={handleToggleSystemMuted}
          />
        ) : (
          <Suspense fallback={<PageLoading />}>
            <div key={view} className="animate-fade-slide-up flex h-full min-h-0 flex-col">
              {view === 'mom' && <MOMPage onStartNewMOM={() => setView('transcript')} />}
              {view === 'generatedMoms' && <GeneratedMOMsPage />}
              {view === 'brief' && <PreMeetingBriefPage />}
              {view === 'templates' && <MOMTemplatesPage />}
              {view === 'tasks' && <TasksPage />}
              {view === 'meetings' && <MeetingsPage />}
              {view === 'analytics' && <AnalyticsPage />}
              {view === 'insights' && (
                <PlaceholderPage
                  title="AI Insights"
                  description="Use the AI side panel in Transcript for live summary, decisions, blockers, and meeting Q&A."
                />
              )}
              {view === 'settings' && <SettingsPage />}
            </div>
          </Suspense>
        )}
      </main>

      <SetupModal
        open={setupOpen}
        onOpenChange={setSetupOpen}
        onStart={handleStartRecording}
        initialAttendees={extensionAttendees}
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
    <div className="flex h-full items-center justify-center p-8">
      <div className="premium-glass max-w-md px-8 py-7 text-center">
        <h1 className="panel-title text-xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

function PageLoading() {
  return (
    <div className="flex h-full items-center justify-center">
      <div className="surface-panel flex items-center gap-3 rounded-2xl px-4 py-3">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary/50 border-t-transparent" />
        <span className="text-sm text-muted-foreground">Loading workspace</span>
      </div>
    </div>
  )
}

function normalizeActiveSpeakerName(name: string) {
  return name
    .replace(/\b(you|me)\b/gi, '')
    .replace(/\b(host|co-host|organizer|presenter)\b/gi, '')
    .replace(/\bis speaking\b/gi, '')
    .replace(/\bspeaking\b/gi, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const ATTENDEE_NOISE = [
  "you're", 'you are', 'continuously', 'framed', 'framing',
  'turn on', 'turn off', 'turn check', 'frame_person',
  'video paused', 'video off', 'video on', 'mic off', 'mic on',
  'pin to', 'unpin', 'pinned', 'remove from call', 'in this call',
  'present now', 'is presenting', 'raise hand', 'hand raised',
  'tile view', 'spotlight', 'people in this call',
]

function dedupeRepeatedTokens(value: string): string {
  const trimmed = value.replace(/\s+/g, ' ').trim()
  if (!trimmed) return trimmed
  const tokens = trimmed.split(' ')
  for (let k = Math.min(4, tokens.length); k >= 2; k--) {
    if (tokens.length % k !== 0) continue
    const seg = tokens.length / k
    const first = tokens.slice(0, seg).join(' ').toLowerCase()
    let match = true
    for (let i = 1; i < k; i++) {
      const next = tokens.slice(i * seg, (i + 1) * seg).join(' ').toLowerCase()
      if (next !== first) { match = false; break }
    }
    if (match) return tokens.slice(0, seg).join(' ')
  }
  return trimmed
}

function isPlausibleAttendeeName(name: string): boolean {
  if (!name) return false
  if (name.length < 2 || name.length > 60) return false
  if (!/[A-Za-z]/.test(name)) return false
  const lower = name.toLowerCase()
  if (ATTENDEE_NOISE.some(token => lower.includes(token))) return false
  const wordCount = name.trim().split(/\s+/).length
  if (wordCount > 5) return false
  return true
}

async function handleExtensionAiChat(prompt: string, useTranscriptContext: boolean): Promise<string> {
  const { callLLM, isLLMConfigured } = await import('./utils/llmClient')
  if (!isLLMConfigured()) {
    throw new Error('No LLM API key configured in app. Open Settings → AI to add one.')
  }

  const trimmed = prompt.trim()
  if (!trimmed) throw new Error('Empty prompt')

  let userMessage = `User question:\n${trimmed}`

  if (useTranscriptContext) {
    const state = useTranscriptStore.getState()
    const attendees = state.meetingAttendees.map(a => `${a.name}${a.role ? ` (${a.role})` : ''}`).join(', ')
    const recentSegments = state.segments.slice(-80)
    const transcript = recentSegments
      .map(s => `${s.speakerName}: ${s.text}`)
      .join('\n')
      .slice(-12000)
    const notes = state.notes.slice(-15).map(n => `- ${n.text}`).join('\n')

    const contextParts = [
      attendees ? `Attendees: ${attendees}` : '',
      state.meetingDomainContext ? `Domain: ${state.meetingDomainContext}` : '',
      transcript ? `Recent transcript:\n${transcript}` : '',
      notes ? `User notes so far:\n${notes}` : '',
    ].filter(Boolean).join('\n\n')

    if (contextParts) {
      userMessage = `${contextParts}\n\n---\n${userMessage}`
    }
  }

  const systemInstruction = [
    'You are FI MOM, an in-meeting assistant.',
    'Answer the user concisely using the provided meeting context.',
    'If the answer is not present in the transcript, say so plainly — do not invent facts.',
    'Prefer short bulleted lists where helpful.',
  ].join(' ')

  return callLLM(userMessage, {
    temperature: 0.3,
    maxOutputTokens: 1024,
    systemInstruction,
  })
}

function sanitizeExtensionAttendees(members: Array<{ name: string }>): Array<{ name: string; role: string }> {
  const seen = new Set<string>()
  const result: Array<{ name: string; role: string }> = []
  for (const m of members) {
    if (!m?.name) continue
    const cleaned = dedupeRepeatedTokens(String(m.name)).trim()
    if (!isPlausibleAttendeeName(cleaned)) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ name: cleaned, role: '' })
  }
  return result
}
