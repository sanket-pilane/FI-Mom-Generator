import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { GeneratedMOM } from '../utils/momFormatter'

export interface GeneratedMOMRecord {
  id: string
  createdAt: number
  updatedAt: number
  title: string
  meetingDate: string
  cloudSyncStatus: 'pending' | 'synced' | 'skipped' | 'failed'
  cloudId?: string
  cloudSyncError?: string
  mom: GeneratedMOM
}

interface MOMArchiveState {
  moms: GeneratedMOMRecord[]
  addGeneratedMOM: (mom: GeneratedMOM) => GeneratedMOMRecord
  updateGeneratedMOMRecord: (id: string, patch: Partial<GeneratedMOMRecord>) => void
  upsertGeneratedMOMs: (records: GeneratedMOMRecord[]) => void
  deleteGeneratedMOM: (id: string) => void
}

function migrateOldMOMSchema(value: any) {
  if (!value || value.metadata) return value
  const vendorItems = Array.isArray(value.actionItemsVendor)
    ? value.actionItemsVendor.map((item: any, i: number) => ({
        serial: item?.serial ?? i + 1, task: item?.task ?? '', owner: item?.owner ?? '',
        group: 'Vendor/Dev Team', priority: migrateOldPriority(item?.priority), due_date: '',
      })).filter((item: any) => item.task)
    : []
  const clientItems = Array.isArray(value.actionItemsClient)
    ? value.actionItemsClient.map((item: any, i: number) => ({
        serial: item?.serial ?? i + 1, task: item?.task ?? '', owner: item?.owner ?? '',
        group: 'Client', priority: migrateOldPriority(item?.priority), due_date: '',
      })).filter((item: any) => item.task)
    : []
  return {
    metadata: {
      title: value.meetingTitle ?? '', meeting_type: '', date: value.meetingDate ?? '',
      date_time: value.meetingTime ?? '', mode: value.mode ?? '',
      meeting_recording: value.meetingRecording ?? '', duration: '', facilitator: '',
      attendees: Array.isArray(value.attendees) ? value.attendees : [],
    },
    executive_summary: '',
    agenda_items: Array.isArray(value.agenda) ? value.agenda : [],
    key_discussions: Array.isArray(value.pointsDiscussed)
      ? value.pointsDiscussed.map((p: any) => ({
          topic: p?.topic ?? '', summary: p?.discussion ?? '', outcome: p?.outcome ?? '',
        })).filter((d: any) => d.topic || d.summary)
      : [],
    decisions: Array.isArray(value.decisions)
      ? value.decisions.map((d: any) => ({
          decision: d?.decision ?? '', decided_by: d?.owner ?? '', rationale: d?.reason ?? '',
        })).filter((d: any) => d.decision)
      : [],
    action_items: [...vendorItems, ...clientItems].map((item, i) => ({ ...item, serial: i + 1 })),
    risks_and_concerns: [], next_steps: '',
    next_meeting: typeof value.nextMeetingDate === 'string' ? value.nextMeetingDate : null,
    low_confidence_items: [], clarification_questions: [],
  }
}

function migrateOldPriority(value: unknown): 'High' | 'Medium' | 'Low' {
  const t = (typeof value === 'string' ? value : '').toLowerCase()
  if (t === 'high') return 'High'
  if (t === 'low') return 'Low'
  return 'Medium'
}

export const useMOMArchiveStore = create<MOMArchiveState>()(
  persist(
    (set) => ({
      moms: [],

      addGeneratedMOM: (mom) => {
        const now = Date.now()
        const record: GeneratedMOMRecord = {
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
          title: mom.metadata?.title || 'Untitled MOM',
          meetingDate: mom.metadata?.date || '',
          cloudSyncStatus: 'pending',
          mom,
        }
        set(state => ({ moms: [record, ...state.moms] }))
        return record
      },

      updateGeneratedMOMRecord: (id, patch) => set(state => ({
        moms: state.moms.map(record => record.id === id ? { ...record, ...patch, updatedAt: Date.now() } : record),
      })),

      upsertGeneratedMOMs: (records) => set(state => {
        const next = new Map(state.moms.map(record => [record.id, record]))
        records.forEach(incoming => {
          const local = next.get(incoming.id)
          if (!local) {
            next.set(incoming.id, incoming)
          } else {
            next.set(incoming.id, incoming.updatedAt > local.updatedAt
              ? { ...local, ...incoming }
              : { ...incoming, ...local }
            )
          }
        })
        return { moms: Array.from(next.values()).sort((a, b) => b.createdAt - a.createdAt) }
      }),

      deleteGeneratedMOM: (id) => set(state => ({
        moms: state.moms.filter(record => record.id !== id),
      })),
    }),
    {
      name: 'fi-mom-generated-moms',
      version: 2,
      migrate: (persistedState: unknown, version: number) => {
        const state = persistedState as any
        if (version < 2 && Array.isArray(state?.moms)) {
          state.moms = state.moms.map((record: any) => {
            if (record?.mom && !record.mom?.metadata) {
              return { ...record, mom: migrateOldMOMSchema(record.mom) }
            }
            return record
          })
        }
        return state
      },
    }
  )
)
