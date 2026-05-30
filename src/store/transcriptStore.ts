import { create } from 'zustand'
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware'

// Debounced localStorage adapter — coalesces rapid writes (e.g. Deepgram interim updates 5–10×/sec)
// into a single localStorage.setItem call. Critical for Hinglish meetings where Devanagari segments
// are ~3× the byte size of Latin text.
const DEBOUNCE_MS = 1_000
const debouncedStorage: StateStorage = (() => {
  let writeTimer: ReturnType<typeof setTimeout> | null = null
  let pendingKey: string | null = null
  let pendingValue: string | null = null

  const flush = () => {
    if (pendingKey !== null && pendingValue !== null) {
      try { localStorage.setItem(pendingKey, pendingValue) } catch (err) { console.error('Debounced storage write failed:', err) }
    }
    writeTimer = null
    pendingKey = null
    pendingValue = null
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', flush)
    window.addEventListener('pagehide', flush)
  }

  return {
    getItem: (name) => localStorage.getItem(name),
    setItem: (name, value) => {
      pendingKey = name
      pendingValue = value
      if (writeTimer) clearTimeout(writeTimer)
      writeTimer = setTimeout(flush, DEBOUNCE_MS)
    },
    removeItem: (name) => {
      if (writeTimer) clearTimeout(writeTimer)
      writeTimer = null
      pendingKey = null
      pendingValue = null
      localStorage.removeItem(name)
    },
  }
})()

export interface TranscriptSegment {
  id: string
  speakerId: number
  speakerName: string
  speakerColor: string
  text: string
  originalText: string   // preserved before AI repair
  confidence: number
  lowConfidence: boolean
  timestamp: number
  start: number
  duration: number
  isRepaired: boolean
  isManuallyEdited: boolean
  detectedLanguage?: string
  words: Array<{ word: string; confidence: number; start: number; end: number }>
}

export interface MeetingAttendee {
  name: string
  role: string
}

export interface MeetingNote {
  id: string
  text: string
  timestamp: number
  source: 'user' | 'extension'
}

export interface LiveInsight {
  id: string
  type: 'task' | 'clarification'
  text: string
  timestamp: number
  dueDate?: string
}

export interface SpeakerEntry {
  id: number
  name: string
  role: string
  color: string
}

export type RepairStatus = 'idle' | 'repairing' | 'allClear'

export type MeetingType = 'general' | 'requirement_gathering' | 'sprint_review' | 'client_review' | 'internal_standup'

interface TranscriptState {
  segments: TranscriptSegment[]
  interimText: string
  isRecording: boolean
  meetingStartTime: number | null
  meetingEndTime: number | null
  meetingAttendees: MeetingAttendee[]
  meetingDomainTerms: string[]
  meetingDomainContext: string
  meetingType: MeetingType
  speakerMap: SpeakerEntry[]
  runningSummary: string
  lastSummaryAt: number | null
  isSummaryUpdating: boolean
  repairStatus: RepairStatus
  isFullyRepaired: boolean
  notes: MeetingNote[]
  insights: LiveInsight[]
  addSegment: (data: Omit<TranscriptSegment, 'id' | 'originalText' | 'isRepaired' | 'isManuallyEdited'>) => void
  updateSegment: (id: string, patch: Partial<TranscriptSegment>) => void
  setMeetingContext: (context: { attendees: MeetingAttendee[]; domainTerms: string[]; domainContext: string; meetingType?: MeetingType }) => void
  setInterim: (text: string) => void
  setRecording: (val: boolean) => void
  setRunningSummary: (summary: string, updatedAt?: number) => void
  setSummaryUpdating: (val: boolean) => void
  setRepairStatus: (status: RepairStatus) => void
  setFullyRepaired: (val: boolean) => void
  initSpeakerMap: (entries: SpeakerEntry[]) => void
  updateSpeakerEntry: (entry: SpeakerEntry) => void
  addNote: (text: string, source?: MeetingNote['source']) => void
  removeNote: (id: string) => void
  addInsight: (insight: LiveInsight) => void
  removeInsight: (id: string) => void
  clearAll: () => void
  getLastNSeconds: (n: number) => TranscriptSegment[]
}

export const useTranscriptStore = create<TranscriptState>()(
  persist(
    (set, get) => ({
      segments: [],
      interimText: '',
      isRecording: false,
      meetingStartTime: null,
      meetingEndTime: null,
      meetingAttendees: [],
      meetingDomainTerms: [],
      meetingDomainContext: '',
      meetingType: 'general' as MeetingType,
      speakerMap: [],
      runningSummary: '',
      lastSummaryAt: null,
      isSummaryUpdating: false,
      repairStatus: 'idle',
      isFullyRepaired: false,
      notes: [],
      insights: [],

      addSegment: (data) => set(state => ({
        segments: [...state.segments, {
          ...data,
          id: crypto.randomUUID(),
          originalText: data.text,
          isRepaired: false,
          isManuallyEdited: false,
        }]
      })),

      updateSegment: (id, patch) => set(state => ({
        segments: state.segments.map(s => s.id === id ? { ...s, ...patch } : s)
      })),

      setMeetingContext: (context) => set({
        meetingAttendees: context.attendees,
        meetingDomainTerms: context.domainTerms,
        meetingDomainContext: context.domainContext,
        meetingType: context.meetingType ?? 'general',
      }),

      setInterim: (text) => set({ interimText: text }),

      setRecording: (val) => set({
        isRecording: val,
        meetingStartTime: val ? Date.now() : null,
        meetingEndTime: val ? null : Date.now()
      }),

      setRunningSummary: (summary, updatedAt = Date.now()) => set({
        runningSummary: summary,
        lastSummaryAt: updatedAt,
      }),

      setSummaryUpdating: (val) => set({ isSummaryUpdating: val }),

      setRepairStatus: (status) => set({ repairStatus: status }),

      setFullyRepaired: (val) => set({ isFullyRepaired: val }),

      initSpeakerMap: (entries) => set({ speakerMap: entries }),

      updateSpeakerEntry: (entry) => set(state => ({
        speakerMap: state.speakerMap.some(e => e.id === entry.id)
          ? state.speakerMap.map(e => e.id === entry.id ? entry : e)
          : [...state.speakerMap, entry],
      })),

      addNote: (text, source = 'user') => set(state => {
        const trimmed = text.trim()
        if (!trimmed) return state
        return {
          notes: [...state.notes, {
            id: crypto.randomUUID(),
            text: trimmed,
            timestamp: Date.now(),
            source,
          }],
        }
      }),

      removeNote: (id) => set(state => ({
        notes: state.notes.filter(n => n.id !== id),
      })),

      addInsight: (insight) => set(state => ({
        insights: [...state.insights, insight]
      })),

      removeInsight: (id) => set(state => ({
        insights: state.insights.filter(i => i.id !== id)
      })),

      clearAll: () => set({
        segments: [],
        interimText: '',
        runningSummary: '',
        lastSummaryAt: null,
        isSummaryUpdating: false,
        repairStatus: 'idle',
        isFullyRepaired: false,
        notes: [],
        insights: [],
        meetingType: 'general',
        meetingStartTime: null,
        meetingEndTime: null,
      }),

      getLastNSeconds: (n) => {
        const cutoff = Date.now() - n * 1000
        return get().segments.filter(s => s.timestamp >= cutoff)
      }
    }),
    {
      name: 'mom-ai-transcript',
      storage: createJSONStorage(() => debouncedStorage),
      version: 1,
      migrate: (persistedState: unknown, version: number) => {
        const state = persistedState as Record<string, unknown> | null
        if (state && version < 1 && 'runingSummary' in state && !('runningSummary' in state)) {
          state.runningSummary = state.runingSummary
          delete state.runingSummary
        }
        return state as never
      },
      partialize: (s) => ({
        segments: s.segments,
        meetingAttendees: s.meetingAttendees,
        meetingDomainTerms: s.meetingDomainTerms,
        meetingDomainContext: s.meetingDomainContext,
        meetingType: s.meetingType,
        speakerMap: s.speakerMap,
        runningSummary: s.runningSummary,
        lastSummaryAt: s.lastSummaryAt,
        notes: s.notes,
        meetingEndTime: s.meetingEndTime,
      })
    }
  )
)
