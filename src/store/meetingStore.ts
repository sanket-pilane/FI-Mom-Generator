import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { TranscriptSegment } from './transcriptStore'
import type { MeetingSummary } from '../utils/meetingAi'

export interface MeetingRecord {
  id: string
  title: string
  createdAt: number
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
  segments: TranscriptSegment[]
  interimText: string
  speakers: string[]
}

interface MeetingState {
  meetings: MeetingRecord[]
  addMeeting: (record: Omit<MeetingRecord, 'id'>) => string
  upsertMeetings: (records: MeetingRecord[]) => void
  updateMeeting: (id: string, patch: Partial<MeetingRecord>) => void
  deleteMeeting: (id: string) => void
}

export const useMeetingStore = create<MeetingState>()(
  persist(
    (set) => ({
      meetings: [],

      addMeeting: (record) => {
        const id = crypto.randomUUID()
        set(state => ({
          meetings: [{ ...record, id }, ...state.meetings].slice(0, 100)
        }))
        return id
      },

      upsertMeetings: (records) => set(state => {
        const byId = new Map<string, MeetingRecord>()
        ;[...records, ...state.meetings].forEach(meeting => {
          const existing = byId.get(meeting.id)
          byId.set(meeting.id, existing ? { ...meeting, ...existing } : meeting)
        })

        return {
          meetings: Array.from(byId.values())
            .sort((a, b) => (b.startedAt ?? b.createdAt) - (a.startedAt ?? a.createdAt))
            .slice(0, 100)
        }
      }),

      updateMeeting: (id, patch) => set(state => ({
        meetings: state.meetings.map(meeting => meeting.id === id ? { ...meeting, ...patch } : meeting)
      })),

      deleteMeeting: (id) => set(state => ({
        meetings: state.meetings.filter(meeting => meeting.id !== id)
      })),
    }),
    { name: 'mom-ai-meetings' }
  )
)
