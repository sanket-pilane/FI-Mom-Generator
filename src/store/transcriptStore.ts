import { create } from 'zustand'
import { persist } from 'zustand/middleware'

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
  words: Array<{ word: string; confidence: number; start: number; end: number }>
}

export interface MeetingAttendee {
  name: string
  role: string
}

export interface SpeakerEntry {
  id: number
  name: string
  role: string
  color: string
}

export type RepairStatus = 'idle' | 'repairing' | 'allClear'

interface TranscriptState {
  segments: TranscriptSegment[]
  interimText: string
  isRecording: boolean
  meetingStartTime: number | null
  meetingAttendees: MeetingAttendee[]
  meetingDomainTerms: string[]
  meetingDomainContext: string
  speakerMap: SpeakerEntry[]
  runingSummary: string
  lastSummaryAt: number | null
  isSummaryUpdating: boolean
  repairStatus: RepairStatus
  addSegment: (data: Omit<TranscriptSegment, 'id' | 'originalText' | 'isRepaired' | 'isManuallyEdited'>) => void
  updateSegment: (id: string, patch: Partial<TranscriptSegment>) => void
  setMeetingContext: (context: { attendees: MeetingAttendee[]; domainTerms: string[]; domainContext: string }) => void
  setInterim: (text: string) => void
  setRecording: (val: boolean) => void
  setRunningSummary: (summary: string, updatedAt?: number) => void
  setSummaryUpdating: (val: boolean) => void
  setRepairStatus: (status: RepairStatus) => void
  initSpeakerMap: (entries: SpeakerEntry[]) => void
  updateSpeakerEntry: (entry: SpeakerEntry) => void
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
      meetingAttendees: [],
      meetingDomainTerms: [],
      meetingDomainContext: '',
      speakerMap: [],
      runingSummary: '',
      lastSummaryAt: null,
      isSummaryUpdating: false,
      repairStatus: 'idle',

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
      }),

      setInterim: (text) => set({ interimText: text }),

      setRecording: (val) => set({
        isRecording: val,
        meetingStartTime: val ? Date.now() : null
      }),

      setRunningSummary: (summary, updatedAt = Date.now()) => set({
        runingSummary: summary,
        lastSummaryAt: updatedAt,
      }),

      setSummaryUpdating: (val) => set({ isSummaryUpdating: val }),

      setRepairStatus: (status) => set({ repairStatus: status }),

      initSpeakerMap: (entries) => set({ speakerMap: entries }),

      updateSpeakerEntry: (entry) => set(state => ({
        speakerMap: state.speakerMap.some(e => e.id === entry.id)
          ? state.speakerMap.map(e => e.id === entry.id ? entry : e)
          : [...state.speakerMap, entry],
      })),

      clearAll: () => set({
        segments: [],
        interimText: '',
        runingSummary: '',
        lastSummaryAt: null,
        isSummaryUpdating: false,
        repairStatus: 'idle',
      }),

      getLastNSeconds: (n) => {
        const cutoff = Date.now() - n * 1000
        return get().segments.filter(s => s.timestamp >= cutoff)
      }
    }),
    {
      name: 'mom-ai-transcript',
      partialize: (s) => ({
        segments: s.segments,
        meetingAttendees: s.meetingAttendees,
        meetingDomainTerms: s.meetingDomainTerms,
        meetingDomainContext: s.meetingDomainContext,
        speakerMap: s.speakerMap,
        runingSummary: s.runingSummary,
        lastSummaryAt: s.lastSummaryAt,
      })
    }
  )
)
