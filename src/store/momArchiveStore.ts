import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { GeneratedMOM } from '../utils/momFormatter'
import { migrateOldMOMSchema } from '../utils/momSchemaMigration'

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
  selectedMomId: string | null
  setSelectedMomId: (id: string | null) => void
  addGeneratedMOM: (mom: GeneratedMOM) => GeneratedMOMRecord
  updateGeneratedMOMRecord: (id: string, patch: Partial<GeneratedMOMRecord>) => void
  upsertGeneratedMOMs: (records: GeneratedMOMRecord[]) => void
  deleteGeneratedMOM: (id: string) => void
  clearMoms: () => void
}

export const useMOMArchiveStore = create<MOMArchiveState>()(
  persist(
    (set) => ({
      moms: [],
      selectedMomId: null,
      setSelectedMomId: (id) => set({ selectedMomId: id }),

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

      clearMoms: () => set({ moms: [] }),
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
