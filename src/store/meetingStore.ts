import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { TranscriptSegment, MeetingNote, MeetingType } from './transcriptStore'
import type { MeetingSummary } from '../utils/meetingAi'

export interface MeetingRecord {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  startedAt: number | null
  endedAt: number
  durationSeconds: number
  fileName: string
  platform?: string
  filePath?: string
  cloudId?: string
  cloudSyncedAt?: number
  cloudSyncStatus?: 'local' | 'pending' | 'synced' | 'failed' | 'skipped'
  cloudSyncError?: string
  transcriptText?: string
  summary?: MeetingSummary
  summaryText?: string
  segments: TranscriptSegment[]
  interimText: string
  speakers: string[]
  notes?: MeetingNote[]
  meetingType?: MeetingType
  zohoMeetingJoinLink?: string
}

interface MeetingState {
  meetings: MeetingRecord[]
  addMeeting: (record: Omit<MeetingRecord, 'id'>) => string
  upsertMeetings: (records: MeetingRecord[]) => void
  updateMeeting: (id: string, patch: Partial<MeetingRecord>) => void
  deleteMeeting: (id: string) => void
  clearMeetings: () => void
}

export const useMeetingStore = create<MeetingState>()(
  persist(
    (set) => ({
      meetings: [],

      addMeeting: (record) => {
        const id = crypto.randomUUID()
        const now = Date.now()
        set(state => ({
          meetings: [{ ...record, id, updatedAt: record.updatedAt ?? now }, ...state.meetings].slice(0, 100)
        }))
        return id
      },

      upsertMeetings: (records) => set(state => {
        const byId = new Map<string, MeetingRecord>(
          state.meetings.map(m => [m.id, m])
        )
        records.forEach(incoming => {
          const local = byId.get(incoming.id)
          if (!local) {
            byId.set(incoming.id, incoming)
          } else {
            const localTime = local.updatedAt ?? local.createdAt
            const cloudTime = incoming.updatedAt ?? incoming.createdAt
            byId.set(incoming.id, cloudTime > localTime
              ? { ...local, ...incoming }
              : { ...incoming, ...local }
            )
          }
        })
        return {
          meetings: Array.from(byId.values())
            .sort((a, b) => (b.startedAt ?? b.createdAt) - (a.startedAt ?? a.createdAt))
            .slice(0, 100)
        }
      }),

      updateMeeting: (id, patch) => set(state => ({
        meetings: state.meetings.map(meeting =>
          meeting.id === id ? { ...meeting, ...patch, updatedAt: Date.now() } : meeting
        )
      })),

      deleteMeeting: (id) => set(state => ({
        meetings: state.meetings.filter(meeting => meeting.id !== id)
      })),

      clearMeetings: () => set({ meetings: [] }),
    }),
    { name: 'mom-ai-meetings' }
  )
)
