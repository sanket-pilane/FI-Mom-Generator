import { useEffect, useState, useCallback, useRef, lazy, Suspense } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import { useDeepgram } from './hooks/useDeepgram'
import { useAudioCapture } from './hooks/useAudioCapture'
import { useGeminiRepair } from './hooks/useGeminiRepair'
import { useTranscriptStore } from './store/transcriptStore'
import { useSettingsStore } from './store/settingsStore'
import { useMeetingStore } from './store/meetingStore'
import { speakerMapper } from './utils/speakerMapper'
import TranscriptPage from './pages/TranscriptPage'
import { useAuthStore } from './store/authStore'
// Lazy-loaded routes — reduce initial bundle. Each chunk loads on first nav.
const AuthPage = lazy(() => import('./pages/AuthPage'))
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const MeetingsPage = lazy(() => import('./pages/MeetingsPageNew'))
const HistoryPage = lazy(() => import('./pages/HistoryPage'))
import { AICopilotWidget } from './components/AICopilotWidget'

const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'))
const MOMPage = lazy(() => import('./pages/MOMPage'))
const GeneratedMOMsPage = lazy(() => import('./pages/GeneratedMOMsPage'))
const PreMeetingBriefPage = lazy(() => import('./pages/PreMeetingBriefPage'))
const MOMTemplatesPage = lazy(() => import('./pages/MOMTemplatesPage'))
const TasksPage = lazy(() => import('./pages/TasksPage'))
const GeneratedFSDsPage = lazy(() => import('./pages/GeneratedFSDsPage'))
import { SetupModal } from './components/SetupModal'
import { MeetingDetectedBanner } from './components/MeetingDetectedBanner'
import { MeetingDetectedModal, type MeetingDetectedPayload } from './components/MeetingDetectedModal'
import { useScheduledMeetingStore } from './store/scheduledMeetingStore'
import { BarChart3, BookOpen, ChevronLeft, ChevronRight, FileText, ListChecks, LogOut, Settings, History, Home } from 'lucide-react'
import { buildLocalSummary, generateTitleFromTranscript } from './utils/meetingAi'
import { createMeetingFileName, createMeetingTitle, formatMeetingRecord, saveMeetingFile } from './utils/meetingFiles'
import { saveMeetingToCloud } from './utils/cloudMeetings'
import { useMOMStore } from './store/momStore'
import { useBAStore } from './store/baStore'
import { useTaskStore } from './store/taskStore'
import { formatTranscriptAsTxt } from './utils/transcriptFormatter'
import { useTaskNotifications } from './hooks/useTaskNotifications'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { extractEmbedding, cosineSimilarity } from './utils/voiceBiometrics'
import { useThreadStore } from './store/threadStore'

type View = 'transcript' | 'mom' | 'generatedMoms' | 'generatedFSDs' | 'brief' | 'templates' | 'tasks' | 'settings' | 'analytics' | 'home' | 'insights' | 'history'

interface ScheduledMeetingPayload {
  title: string
  description?: string
  startTime: string
  meetingLink: string
  platform: string
  organizer?: string
  attendees: Array<{ name: string; email?: string }>
}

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
  { id: 'home' as const, label: 'Home', icon: Home },
  { id: 'analytics' as const, label: 'Analytics', icon: BarChart3 },
  { id: 'history' as const, label: 'History', icon: History },
  { id: 'transcript' as const, label: 'Transcript', icon: FileText, shortcut: 'Alt + R' },
  { id: 'generatedMoms' as const, label: 'MOM', icon: ListChecks },
  { id: 'generatedFSDs' as const, label: 'BRDs', icon: BookOpen },
]


export default function App() {
  const [view, setView] = useState<View>('home')
  const [tempSkipOnboarding, setTempSkipOnboarding] = useState(false)
  const [momPageTab, setMomPageTab] = useState<'mom' | 'fsd'>('mom')
  const [sidebarExpanded, setSidebarExpanded] = useState(true)
  const [selectedHistoryMeetingId, setSelectedHistoryMeetingId] = useState<string | null>(null)
  const [setupOpen, setSetupOpen] = useState(false)

  const [detectedMeeting, setDetectedMeeting] = useState<{ platform: string, window_title: string } | undefined>()
  const [extensionMeeting, setExtensionMeeting] = useState<MeetingDetectedPayload | null>(null)
  const [extensionAttendees, setExtensionAttendees] = useState<Array<{ name: string; role: string; email?: string }>>([])
  const [micMuted, setMicMuted] = useState(false)
  const [systemMuted, setSystemMuted] = useState(false)
  const dismissedMeetingIds = useRef<Set<string>>(new Set())
  const activeSpeakerRef = useRef<{ name: string; receivedAt: number } | null>(null)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const userMenuRef = useRef<HTMLDivElement>(null)

  const micBufferRef = useRef<Float32Array[]>([])
  const micSamplesCountRef = useRef(0)
  const channelZeroSpeakerIdRef = useRef<number | null>(null)
  const biometricMatchedNameRef = useRef<string | null>(null)
  const zohoMeetingJoinLinkRef = useRef<string | null>(null)

  const settings = useSettingsStore()
  const { addSegment, setInterim, setRecording, clearAll, setMeetingContext } = useTranscriptStore()
  const isRecording = useTranscriptStore(s => s.isRecording)
  const addMeeting = useMeetingStore(s => s.addMeeting)
  const updateMeeting = useMeetingStore(s => s.updateMeeting)
  const { connect, disconnect, sendChunk, onTranscript } = useDeepgram()

  const runLiveVoiceMatching = useCallback(async (audioData: Float32Array, sampleRate: number, enrolled: any[]) => {
    try {
      const embedding = await extractEmbedding(audioData, sampleRate)
      if (!embedding) return

      let bestMatchName = ''
      let bestSimilarity = 0.65

      for (const voice of enrolled) {
        const similarity = cosineSimilarity(embedding, new Float32Array(voice.embedding))
        console.log(`[Biometrics] Match similarity with "${voice.name}":`, similarity)
        if (similarity > bestSimilarity) {
          bestSimilarity = similarity
          bestMatchName = voice.name
        }
      }

      if (bestMatchName) {
        console.log(`[Biometrics] High confidence match: "${bestMatchName}" (score: ${bestSimilarity})`)
        biometricMatchedNameRef.current = bestMatchName
        if (channelZeroSpeakerIdRef.current !== null) {
          speakerMapper.assignName(channelZeroSpeakerIdRef.current, bestMatchName)
        }
        toast.success(`Voice resolved to "${bestMatchName}"`, {
          description: `Biometric matching identified speaker as ${bestMatchName}.`
        })
      }
    } catch (err) {
      console.error('[Biometrics] Live voice matching failed:', err)
    }
  }, [])

  const handleAudioChunk = useCallback((buffer: ArrayBuffer) => {
    sendChunk(buffer)

    if (!useTranscriptStore.getState().isRecording) return
    const saved = localStorage.getItem('mom-ai-voice-prints')
    if (!saved) return
    let enrolled: any[] = []
    try { enrolled = JSON.parse(saved) } catch { return }
    if (enrolled.length === 0) return

    const isWindows = typeof window !== 'undefined' && window.navigator.userAgent.toLowerCase().includes('windows')
    const channels = isWindows ? 2 : 1
    const int16Array = new Int16Array(buffer)
    const numSamples = int16Array.length / channels
    const micSamples = new Float32Array(numSamples)

    for (let i = 0; i < numSamples; i++) {
      micSamples[i] = int16Array[i * channels] / 32768.0
    }

    micBufferRef.current.push(micSamples)
    micSamplesCountRef.current += numSamples

    // 5 seconds at 48000 Hz = 240,000 samples
    if (micSamplesCountRef.current >= 240000) {
      const allSamples = new Float32Array(micSamplesCountRef.current)
      let offset = 0
      for (const chunk of micBufferRef.current) {
        allSamples.set(chunk, offset)
        offset += chunk.length
      }
      micBufferRef.current = []
      micSamplesCountRef.current = 0

      runLiveVoiceMatching(allSamples, 48000, enrolled)
    }
  }, [sendChunk, runLiveVoiceMatching])

  const { startCapture, stopCapture, toggleMicMute, toggleSystemMute } = useAudioCapture({ onChunk: handleAudioChunk })
  const { startRepairLoop, stopRepairLoop, finalizeRepair } = useGeminiRepair()

  useTaskNotifications()

  // Auth gate — initialize once, show auth page when Supabase is configured and no session
  const { session, initialized, initialize, user, signOut: authSignOut } = useAuthStore()
  useEffect(() => initialize(), [])

  useEffect(() => {
    if (session) {
      localStorage.setItem('onboarding_completed', 'true')
      // Trigger sync engine to pull remote records immediately upon login
      import('./utils/syncEngine').then(({ triggerSync }) => {
        triggerSync()
      }).catch(err => console.error('Failed to trigger sync on login:', err))
    }
  }, [session])

  // Click-outside for user menu popover
  useEffect(() => {
    if (!userMenuOpen) return
    const handler = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [userMenuOpen])

  const handleSignOut = async () => {
    setUserMenuOpen(false)
    useTranscriptStore.getState().clearAll()
    useMOMStore.getState().resetMOM()
    useBAStore.getState().clearBA()
    setTempSkipOnboarding(false)
    await authSignOut()
  }

  useEffect(() => {
    // Run background cleanups
    useTaskStore.getState().cleanupOldTasks()

    // 1-hour automatic transcript clear check
    const checkAutoClear = () => {
      const { meetingEndTime, clearAll, segments } = useTranscriptStore.getState()
      if (meetingEndTime && Date.now() - meetingEndTime > 3600 * 1000 && segments.length > 0) {
        clearAll()
        toast.info("Active transcript cleared after 1 hour of meeting completion.")
      }
    }
    checkAutoClear()
    const clearTimer = setInterval(checkAutoClear, 30000) // check every 30 seconds

    // Initialize background sync engine
    import('./utils/syncEngine').then(({ initializeSyncEngine }) => {
      initializeSyncEngine()
    }).catch(err => {
      console.error('Failed to load sync engine:', err)
    })

    return () => clearInterval(clearTimer)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark' || settings.theme === 'purple' || settings.theme === 'meeting360')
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

        // Channel separation mapping: Channel 0 is always local microphone (Self)
        if (event.channelIndex === 0) {
          channelZeroSpeakerIdRef.current = event.speakerId
          const assignedName = biometricMatchedNameRef.current || useAuthStore.getState().user?.user_metadata?.full_name || useTranscriptStore.getState().meetingAttendees[0]?.name || 'Host'
          speakerMapper.assignName(event.speakerId, assignedName)
        } else if (event.channelIndex === 1) {
          const hostName = biometricMatchedNameRef.current || useAuthStore.getState().user?.user_metadata?.full_name || useTranscriptStore.getState().meetingAttendees[0]?.name || 'Host'
          const resolvedName = speakerMapper.resolve(event.speakerId)
          if (event.speakerId === channelZeroSpeakerIdRef.current || resolvedName === hostName) {
            speakerMapper.assignName(event.speakerId, `Speaker ${event.speakerId}`)
          }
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
    let isUnmounted = false
    const activeUnlistens: (() => void)[] = []

    Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/event'),
    ]).then(([{ isTauri, invoke }, { listen }]) => {
      if (isUnmounted || !isTauri()) return

      const addListener = <T,>(event: string, handler: (e: { payload: T }) => void) => {
        listen<T>(event, handler).then(fn => {
          if (isUnmounted) {
            fn()
          } else {
            activeUnlistens.push(fn)
          }
        })
      }

      addListener<{ platform: string, process_name: string, is_dedicated_app: boolean }>('meeting-detected', (e) => {
        setDetectedMeeting({ platform: e.payload.platform, window_title: e.payload.process_name })
        if (settings.autoStart && e.payload.is_dedicated_app) setSetupOpen(true)
      })

      addListener<void>('meeting-ended', () => {
        setDetectedMeeting(undefined)
        handleStopRecording()
      })

      addListener<string>('audio-capture-error', (e) => {
        stopRepairLoop()
        setRecording(false)
        setInterim('')
        setMicMuted(false)
        setSystemMuted(false)
        activeSpeakerRef.current = null
        toast.error('Audio capture failed', { description: e.payload })
      })

      addListener<MeetingDetectedPayload>('extension-meeting-detected', (e) => {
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

        // Add extension live detected meetings to the scheduled meetings store so they show in MeetingsPage
        const title = e.payload.host 
          ? `${e.payload.host}'s ${e.payload.platform} Meeting` 
          : `${e.payload.platform} Meeting (${e.payload.meetingId})`

        useScheduledMeetingStore.getState().addMeeting({
          title,
          description: `Live detected meeting on ${e.payload.platform}. Link: ${e.payload.meetingUrl}`,
          startTime: e.payload.detectedAt || new Date().toISOString(),
          meetingLink: e.payload.meetingUrl,
          platform: e.payload.platform,
          organizer: e.payload.host || undefined,
          attendees: cleaned.map(a => ({ name: a.name, email: a.email || undefined })),
        })
      })

      addListener<ActiveSpeakerPayload>('extension-active-speaker', (e) => {
        const name = normalizeActiveSpeakerName(e.payload.speakerName)
        if (!name) return
        activeSpeakerRef.current = { name, receivedAt: Date.now() }
      })

      addListener<AiChatRequestEvent>('extension-ai-chat-request', async (e) => {
        const { requestId, prompt, useTranscriptContext } = e.payload
        try {
          const answer = await handleExtensionAiChat(prompt, useTranscriptContext)
          await invoke('complete_ai_chat', { requestId, answer, error: null })
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          await invoke('complete_ai_chat', { requestId, answer: null, error: message }).catch(() => { })
        }
      })

      addListener<MeetingNoteEvent>('extension-meeting-note', (e) => {
        const text = (e.payload.text ?? '').trim()
        if (!text) return
        useTranscriptStore.getState().addNote(text, 'extension')
      })

      addListener<ScheduledMeetingPayload>('extension-scheduled-meeting', (e) => {
        const payload = e.payload
        const added = useScheduledMeetingStore.getState().addMeeting({
          title: payload.title,
          description: payload.description,
          startTime: payload.startTime,
          meetingLink: payload.meetingLink,
          platform: payload.platform,
          organizer: payload.organizer,
          attendees: payload.attendees || [],
        })

        // Quietly auto-save new scanned attendees to settings directory
        if (payload.attendees && payload.attendees.length > 0) {
          const settingsStore = useSettingsStore.getState()
          const current = [...(settingsStore.savedParticipants || [])]
          let updated = false

          payload.attendees.forEach(att => {
            let email = (att.email || '').trim().toLowerCase()
            let name = (att.name || '').trim()

            // Extract name prefix before @ if name is email-like or empty
            if (name.includes('@')) {
              if (!email) email = name.toLowerCase()
              const prefix = name.split('@')[0]
              name = prefix
                .replace(/[\._-]/g, ' ')
                .split(/\s+/)
                .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
                .join(' ')
            } else if (!name && email) {
              const prefix = email.split('@')[0]
              name = prefix
                .replace(/[\._-]/g, ' ')
                .split(/\s+/)
                .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
                .join(' ')
            }

            if (!name) return

            // Clean up role labels from name just in case
            name = name.replace(/\s+(?:Participant|Organizer|Host|Presenter|Attendee|Guest)\b/gi, '').trim()

            // Check if attendee name or email already exists in directory (case-insensitive)
            const exists = current.some(p => 
              (email && p.email?.toLowerCase().trim() === email.toLowerCase().trim()) || 
              p.name.toLowerCase().trim() === name.toLowerCase().trim()
            )

            if (!exists) {
              current.push({
                id: crypto.randomUUID(),
                name,
                role: 'Participant', // Default role
                email,
                hidden: true // Auto-saved is hidden from the main list in settings
              })
              updated = true
            }
          })

          if (updated) {
            settingsStore.updateSettings({ savedParticipants: current })
          }
        }

        if (added) {
          toast.success('Meeting detected', { description: payload.title })
          const userId = useAuthStore.getState().user?.id
          if (userId) {
            useScheduledMeetingStore.getState().syncToSupabase(userId).catch(() => {})
          }
        }
      })

      // Handle cold launch via fi-mom:// deep link (app was not running when extension triggered)
      import('@tauri-apps/plugin-deep-link').then(({ onOpenUrl }) => {
        if (isUnmounted) return
        onOpenUrl((_urls: string[]) => {
          // deep link received
        })
      }).catch(() => { /* deep-link plugin unavailable in dev browser mode */ })
    })

    return () => {
      isUnmounted = true
      activeUnlistens.forEach(fn => fn())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.autoStart])

  const handleStartRecording = useCallback(async (setupData: {
    attendees: Array<{ name: string; role: string }>
    keyterms: string[]
    domainTerms: string[]
    domainContext: string
    meetingType?: import('./store/transcriptStore').MeetingType
    baContext?: import('./store/baStore').BAContext
    zohoMeetingJoinLink?: string
  }) => {
    clearAll()
    activeSpeakerRef.current = null
    setExtensionAttendees([])
    micBufferRef.current = []
    micSamplesCountRef.current = 0
    channelZeroSpeakerIdRef.current = null
    biometricMatchedNameRef.current = null
    zohoMeetingJoinLinkRef.current = setupData.zohoMeetingJoinLink || null
    setMeetingContext({
      attendees: setupData.attendees,
      domainTerms: setupData.domainTerms,
      domainContext: setupData.domainContext,
      meetingType: setupData.meetingType,
    })
    if (setupData.baContext) {
      useBAStore.getState().setContext(setupData.baContext)
    } else if (setupData.meetingType !== 'requirement_gathering') {
      useBAStore.getState().clearBA()
    }
    speakerMapper.init(setupData.attendees.map((a, i) => ({ id: i, name: a.name, role: a.role })))

    try {
      const isWindows = typeof window !== 'undefined' && window.navigator.userAgent.toLowerCase().includes('windows');
      await connect({
        apiKey: settings.deepgramApiKey,
        keyterms: setupData.keyterms,
        language: settings.language,
        confidenceThreshold: settings.confidenceThreshold,
        channels: isWindows ? 2 : 1,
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
    const transcriptState = useTranscriptStore.getState()
    const wasRecording = transcriptState.isRecording
    const startedAt = transcriptState.meetingStartTime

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

    // Final AI repair pass — translates/cleans any segments the live loop didn't get to.
    // Wrapped in try/catch so a Gemini failure doesn't block meeting save.
    try {
      const currentTranscriptState = useTranscriptStore.getState()
      await finalizeRepair({
        geminiApiKey: settings.geminiApiKey,
        domainContext: currentTranscriptState.meetingDomainContext,
        domainTerms: currentTranscriptState.meetingDomainTerms,
        speakerNames: currentTranscriptState.meetingAttendees.map(a => a.name),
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
      title: createMeetingTitle(
        startedAt,
        endedAt,
        snapshot.meetingDomainContext,
        snapshot.meetingType,
        useBAStore.getState().context
      ),
      createdAt: endedAt,
      updatedAt: endedAt,
      startedAt,
      endedAt,
      durationSeconds: startedAt ? Math.max(0, Math.round((endedAt - startedAt) / 1000)) : 0,
      fileName: createMeetingFileName(
        startedAt,
        endedAt,
        snapshot.meetingDomainContext,
        snapshot.meetingType,
        useBAStore.getState().context
      ),
      platform: detectedMeeting?.platform ?? 'Unknown',
      cloudSyncStatus: 'pending' as const,
      summary,
      segments: snapshot.segments.map(segment => ({
        ...segment,
        words: segment.words ? [...segment.words] : [],
      })),
      interimText: snapshot.interimText,
      speakers: Array.from(new Set(snapshot.segments.map(segment => segment.speakerName))),
      notes: snapshot.notes.map(n => ({ ...n })),
      meetingType: snapshot.meetingType,
      zohoMeetingJoinLink: zohoMeetingJoinLinkRef.current || undefined,
    }
    const transcriptText = formatMeetingRecord({ ...meetingRecord, id: 'preview' })
    const savedMeetingId = addMeeting({ ...meetingRecord, transcriptText })

    // Link meeting to the active thread if one was selected during setup
    const activeThreadId = useThreadStore.getState().activeThreadId
    if (activeThreadId) {
      useThreadStore.getState().addNode(activeThreadId, {
        meetingId: savedMeetingId,
        label: meetingRecord.title,
        x: 150 + Math.random() * 100,
        y: 150 + Math.random() * 100,
      })
    }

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

  useKeyboardShortcuts({
    onToggleRecord: () => {
      if (isRecording) {
        handleStopRecording()
      } else {
        setSetupOpen(true)
      }
    },
    onToggleMic: () => {
      handleToggleMicMuted(!micMuted)
    },
    onToggleSystem: () => {
      handleToggleSystemMuted(!systemMuted)
    },
    onToggleSidebar: () => {
      setSidebarExpanded(prev => !prev)
    },
    onOpenSetup: () => {
      setSetupOpen(true)
    },
    onNavigateSettings: () => {
      setView('settings')
    }
  })

  // Auth gate: show spinner while initializing, then onboarding / auth page if Supabase is configured + no session
  const supabaseConfigured = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
  if (!initialized) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-3 rounded-2xl border border-border/30 bg-card/60 px-5 py-3.5 backdrop-blur-xl">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary/40 border-t-primary" />
          <span className="text-sm text-muted-foreground">Initializing workspace…</span>
        </div>
      </div>
    )
  }

  if (supabaseConfigured && !session && !tempSkipOnboarding) {
    return (
      <Suspense fallback={
        <div className="flex h-screen items-center justify-center" style={{ background: '#080810' }}>
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-purple-500/40 border-t-purple-500" />
        </div>
      }>
        <OnboardingPage onComplete={() => setTempSkipOnboarding(true)} />
      </Suspense>
    )
  }

  if (supabaseConfigured && !session) {
    return (
      <Suspense fallback={
        <div className="flex h-screen items-center justify-center" style={{ background: '#080810' }}>
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-purple-500/40 border-t-purple-500" />
        </div>
      }>
        <AuthPage />
      </Suspense>
    )
  }

  return (
    <div className={`relative flex h-screen overflow-hidden bg-background text-foreground transition-shadow duration-300 ${isRecording ? 'shadow-[inset_0_0_0_2px_rgba(239,68,68,0.45)]' : ''}`}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(139,92,246,0.12),transparent_28%),radial-gradient(circle_at_top_right,rgba(45,212,191,0.08),transparent_24%)]" />
      <nav
        className={`glass relative z-20 flex flex-col border-r border-sidebar-border/70 py-4 transition-all duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${sidebarExpanded ? 'w-60 shadow-soft' : 'w-16'}`}
      >
        {/* Toggle Button */}
        <button
          type="button"
          onClick={() => setSidebarExpanded(!sidebarExpanded)}
          className="absolute -right-3 top-6 z-30 flex h-6 w-6 items-center justify-center rounded-full border border-sidebar-border bg-background text-muted-foreground shadow-soft hover:bg-accent hover:text-foreground transition-all duration-200 cursor-pointer"
          title={sidebarExpanded ? "Collapse sidebar" : "Expand sidebar"}
        >
          {sidebarExpanded ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>

        <div className={`mb-4 transition-all duration-300 ${sidebarExpanded ? 'px-3' : 'px-2.5'}`}>
          <div className={`flex flex-col gap-2.5 px-3.5 py-2 transition-all duration-300 ${sidebarExpanded ? '' : 'items-center justify-center px-1'}`}>
            {sidebarExpanded ? (
              <div className="flex flex-col gap-2.5">
                {/* AI-Powered Pill Badge */}
                <div className="inline-flex self-start items-center gap-1.5 rounded-[20px] border border-[rgba(59,130,246,0.3)] bg-[rgba(59,130,246,0.12)] px-[10px] py-[3px]">
                  <span className="h-[6px] w-[6px] rounded-full bg-[#3B82F6] brand-pulse-dot" />
                  <span className="text-[9px] font-medium text-[#93C5FD] tracking-wide uppercase font-sans">AI-Powered</span>
                </div>
                {/* Logo and Subtitle */}
                <div className="flex flex-col">
                  <div className="text-[18px] font-bold text-black dark:text-white font-heading leading-tight tracking-tight">
                    Meeting<span className="text-[#3B82F6]">360</span>
                  </div>
                  <div className="text-[10px] text-[#475569] font-sans tracking-[0.05em] leading-normal uppercase">
                    Meeting intelligence
                  </div>
                </div>
              </div>
            ) : (
              // Collapsed state: just show the pulsing dot badge, or a mini version
              <div className="relative flex flex-col items-center justify-center h-8 w-8">
                <span className="h-5 w-5 rounded-full border border-[rgba(59,130,246,0.3)] bg-[rgba(59,130,246,0.12)] flex items-center justify-center">
                  <span className="h-[6px] w-[6px] rounded-full bg-[#3B82F6] brand-pulse-dot" />
                </span>
              </div>
            )}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto no-scrollbar py-1 flex flex-col gap-1.5 px-2.5">
          {navItems.map(item => {
            const Icon = item.icon
            const active = view === item.id
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                onClick={() => {
                  setView(item.id)
                  setSelectedHistoryMeetingId(null)
                }}
                title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
                className={`group relative flex h-11 w-full items-center overflow-hidden rounded-2xl text-sm font-medium transition-all duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${sidebarExpanded ? 'gap-3 px-3 justify-start' : 'justify-center px-0'} ${active
                  ? 'animate-nav-active-glow border border-primary/20 bg-primary/12 text-foreground shadow-[0_18px_34px_-26px_rgba(139,92,246,0.8)]'
                  : 'border border-transparent text-muted-foreground hover:border-white/6 hover:bg-white/[0.03] hover:text-foreground'
                  }`}
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-all duration-300 ${active
                  ? 'bg-primary/16 text-primary shadow-[0_16px_28px_-22px_rgba(139,92,246,0.82)]'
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

        {/* Settings button and User profile at sidebar bottom */}
        <div className="mt-auto px-2.5 pb-2 pt-1 flex flex-col gap-1.5 transition-all duration-300">
          {/* Settings Button */}
          <button
            id="nav-settings"
            onClick={() => setView('settings')}
            title="Settings (Alt + ,)"
            className={`group relative flex h-11 w-full items-center overflow-hidden rounded-2xl text-sm font-medium transition-all duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${sidebarExpanded ? 'gap-3 px-3 justify-start' : 'justify-center px-0'} ${view === 'settings'
              ? 'animate-nav-active-glow border border-primary/20 bg-primary/12 text-foreground shadow-[0_18px_34px_-26px_rgba(139,92,246,0.8)]'
              : 'border border-transparent text-muted-foreground hover:border-white/6 hover:bg-white/[0.03] hover:text-foreground'
              }`}
          >
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-all duration-300 ${view === 'settings'
              ? 'bg-primary/16 text-primary shadow-[0_16px_28px_-22px_rgba(139,92,246,0.82)]'
              : 'bg-transparent text-muted-foreground group-hover:text-foreground'
              }`}>
              <Settings className={`transition-all duration-300 ${view === 'settings' ? 'h-[1.125rem] w-[1.125rem] scale-110' : 'h-[1.05rem] w-[1.05rem]'}`} />
            </span>
            <span className={`overflow-hidden whitespace-nowrap transition-all duration-300 ${sidebarExpanded ? 'ml-1 w-auto opacity-100' : 'w-0 opacity-0'}`}>
              Settings
            </span>
          </button>

          {/* User profile */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen(o => !o)}
              title={sidebarExpanded ? undefined : (user?.email ?? 'Account')}
              className={`group flex h-11 w-full items-center rounded-2xl border border-transparent text-sm transition-all duration-300 hover:border-white/6 hover:bg-white/[0.03] ${sidebarExpanded ? 'gap-3 px-2 justify-start' : 'justify-center px-0'}`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[linear-gradient(135deg,rgba(139,92,246,0.35),rgba(45,212,191,0.3))] text-[13px] font-semibold text-foreground">
                {(user?.user_metadata?.full_name?.[0] ?? user?.email?.[0] ?? '?').toUpperCase()}
              </span>
              <div className={`min-w-0 overflow-hidden transition-all duration-300 ${sidebarExpanded ? 'max-w-[9rem] opacity-100' : 'w-0 opacity-0'}`}>
                <div className="truncate text-[12px] font-medium leading-none text-foreground">
                  {user?.user_metadata?.full_name ?? 'Account'}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                  {user?.email ?? ''}
                </div>
              </div>
            </button>

            {userMenuOpen && (
              <div className="absolute bottom-full left-0 z-50 mb-2 w-56 rounded-2xl border border-border/50 glass-strong p-2 shadow-soft">
                <div className="mb-2 border-b border-border/30 px-3 py-2">
                  <div className="truncate text-[13px] font-medium text-foreground">
                    {user?.user_metadata?.full_name ?? 'User'}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {user?.email ?? ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-destructive transition-colors hover:bg-destructive/10"
                >
                  <LogOut className="h-4 w-4" />
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </nav>

      {/* Main content */}
      <main className="page-shell relative z-10 flex flex-1 flex-col overflow-hidden">
        <MeetingDetectedBanner platform={detectedMeeting?.platform} />

        <AnimatePresence mode="wait">
          <motion.div
            key={view}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15, ease: 'easeInOut' }}
            className="flex-1 min-h-0 flex flex-col h-full"
          >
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
                <div className="flex h-full min-h-0 flex-col">
                  {view === 'mom' && (
                    <MOMPage
                      onStartNewMOM={() => setView('transcript')}
                      setView={(v) => {
                        setView(v)
                        if (v !== 'mom') setMomPageTab('mom')
                      }}
                      initialTab={momPageTab}
                    />
                  )}
                  {view === 'generatedMoms' && (
                    <GeneratedMOMsPage 
                      onNavigateToTranscript={() => setView('transcript')} 
                      onNavigateToTasks={() => setView('tasks')}
                    />
                  )}
                  {view === 'generatedFSDs' && <GeneratedFSDsPage />}
                  {view === 'brief' && <PreMeetingBriefPage />}
                  {view === 'templates' && <MOMTemplatesPage />}
                  {view === 'tasks' && <TasksPage onBack={() => setView('home')} />}
                  {view === 'home' && (
                    <MeetingsPage
                      selectedMeetingId={selectedHistoryMeetingId}
                      onSelectMeeting={setSelectedHistoryMeetingId}
                      onStartNewMeeting={() => {
                        setView('transcript')
                        setSetupOpen(true)
                      }}
                    />
                  )}
                  {view === 'history' && (
                    <HistoryPage
                      selectedMeetingId={selectedHistoryMeetingId}
                      onSelectMeeting={setSelectedHistoryMeetingId}
                      setView={setView}
                      setMomTab={setMomPageTab}
                    />
                  )}
                  {view === 'analytics' && (
                    <AnalyticsPage
                      onSelectMeeting={(id) => {
                        setSelectedHistoryMeetingId(id)
                        setView('history')
                      }}
                      onViewAllMeetings={() => setView('history')}
                    />
                  )}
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
          </motion.div>
        </AnimatePresence>

        {/* Globally persistent AI Copilot Widget */}
        <AICopilotWidget
          onSelectMeeting={setSelectedHistoryMeetingId}
          setView={setView}
          view={view}
          micMuted={micMuted}
          onToggleMicMuted={() => handleToggleMicMuted(!micMuted)}
          systemMuted={systemMuted}
          onToggleSystemMuted={() => handleToggleSystemMuted(!systemMuted)}
        />
      </main>

      <SetupModal
        open={setupOpen}
        onOpenChange={(open) => {
          setSetupOpen(open)
        }}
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
    const { retrieveRelevantSegments, formatSegmentsForAi } = await import('./utils/meetingAi')
    const state = useTranscriptStore.getState()
    const attendees = state.meetingAttendees.map(a => `${a.name}${a.role ? ` (${a.role})` : ''}`).join(', ')

    // RAG Retrieval over active segments
    const relevantSegments = retrieveRelevantSegments(state.segments, trimmed, 25)
    const transcript = formatSegmentsForAi(relevantSegments)
    const wasTruncated = state.segments.length > relevantSegments.length
    const notes = state.notes.slice(-15).map(n => `- ${n.text}`).join('\n')

    const activeMOM = useMOMStore.getState().generatedMOM
    const activeMOMText = activeMOM ? `Active MOM:\nTitle: ${activeMOM.metadata?.title || 'Untitled'}\nSummary: ${activeMOM.executive_summary}\nAction Items: ${JSON.stringify(activeMOM.action_items)}\nDecisions: ${JSON.stringify(activeMOM.decisions)}` : ''

    const contextParts = [
      attendees ? `Attendees: ${attendees}` : '',
      state.meetingDomainContext ? `Domain: ${state.meetingDomainContext}` : '',
      state.runningSummary ? `Meeting summary so far:\n${state.runningSummary}` : '',
      transcript ? `Transcript excerpts:\n${wasTruncated ? '[Showing relevant excerpts of transcript only]\n' : ''}${transcript}` : '',
      notes ? `User notes so far:\n${notes}` : '',
      activeMOMText,
    ].filter(Boolean).join('\n\n')

    if (contextParts) {
      userMessage = `${contextParts}\n\n---\n${userMessage}`
    }
  }

  const systemInstruction = [
    'You are Meeting 360, an in-meeting assistant.',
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

function sanitizeExtensionAttendees(members: Array<{ name: string; email?: string | null }>): Array<{ name: string; role: string; email?: string }> {
  const seen = new Set<string>()
  const result: Array<{ name: string; role: string; email?: string }> = []
  for (const m of members) {
    if (!m?.name && !m?.email) continue
    let email = m.email?.trim() || ''
    let name = m.name?.trim() || ''
    
    // Derive name from email if missing
    if (!name && email) {
      const prefix = email.split('@')[0]
      name = prefix
        .replace(/[\._-]/g, ' ')
        .split(/\s+/)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ')
    }
    
    const cleaned = dedupeRepeatedTokens(String(name)).trim()
    if (!isPlausibleAttendeeName(cleaned)) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ name: cleaned, role: '', email })
  }
  return result
}
