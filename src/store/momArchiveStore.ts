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
          title: mom.meetingTitle || 'Untitled MOM',
          meetingDate: mom.meetingDate,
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
    { name: 'fi-mom-generated-moms' }
  )
)
