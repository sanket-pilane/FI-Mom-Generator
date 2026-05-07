import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { TranscriptSegment } from './transcriptStore'

export interface MeetingRecord {
  id: string
  title: string
  createdAt: number
  startedAt: number | null
  endedAt: number
  durationSeconds: number
  segments: TranscriptSegment[]
  interimText: string
  speakers: string[]
}

interface MeetingState {
  meetings: MeetingRecord[]
  addMeeting: (record: Omit<MeetingRecord, 'id'>) => string
  deleteMeeting: (id: string) => void
}

export const useMeetingStore = create<MeetingState>()(
  persist(
    (set) => ({
      meetings: [],

      addMeeting: (record) => {
        const id = crypto.randomUUID()
        set(state => ({
          meetings: [{ ...record, id }, ...state.meetings].slice(0, 50)
        }))
        return id
      },

      deleteMeeting: (id) => set(state => ({
        meetings: state.meetings.filter(meeting => meeting.id !== id)
      })),
    }),
    { name: 'mom-ai-meetings' }
  )
)
