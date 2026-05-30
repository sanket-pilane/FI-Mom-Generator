import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { FSDDocument } from '../utils/baAi'

export interface FSDRecord {
  id: string
  createdAt: number
  updatedAt: number
  title: string
  folderName: string | null
  cloudSyncStatus: 'pending' | 'synced' | 'skipped' | 'failed'
  cloudId?: string
  cloudSyncError?: string
  fsd: FSDDocument
}

interface FSDArchiveState {
  fsds: FSDRecord[]
  customFolders: string[]
  addFSD: (fsd: FSDDocument) => FSDRecord
  updateFSDRecord: (id: string, patch: Partial<FSDRecord>) => void
  deleteFSD: (id: string) => void
  moveFSDToFolder: (id: string, folderName: string | null) => void
  renameFolderInAll: (oldName: string, newName: string) => void
  deleteFolderAndUngroup: (folderName: string) => void
  addCustomFolder: (name: string) => void
  removeCustomFolder: (name: string) => void
  upsertFSDs: (records: FSDRecord[]) => void
  clearFsds: () => void
}

export const useFSDArchiveStore = create<FSDArchiveState>()(
  persist(
    (set) => ({
      fsds: [],
      customFolders: [],

      addFSD: (fsd) => {
        const now = Date.now()
        const record: FSDRecord = {
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
          title: fsd.docInfo.title || 'Untitled FSD',
          folderName: null,
          cloudSyncStatus: 'pending',
          fsd,
        }
        set(state => ({ fsds: [record, ...state.fsds] }))
        return record
      },

      updateFSDRecord: (id, patch) => set(state => ({
        fsds: state.fsds.map(r => r.id === id ? { ...r, ...patch, updatedAt: Date.now() } : r),
      })),

      deleteFSD: (id) => set(state => ({
        fsds: state.fsds.filter(r => r.id !== id),
      })),

      moveFSDToFolder: (id, folderName) => set(state => ({
        fsds: state.fsds.map(r => r.id === id ? { ...r, folderName, updatedAt: Date.now() } : r),
      })),

      renameFolderInAll: (oldName, newName) => set(state => ({
        fsds: state.fsds.map(r =>
          r.folderName === oldName ? { ...r, folderName: newName, updatedAt: Date.now() } : r,
        ),
        customFolders: state.customFolders.map(f => f === oldName ? newName : f),
      })),

      deleteFolderAndUngroup: (folderName) => set(state => ({
        fsds: state.fsds.map(r =>
          r.folderName === folderName ? { ...r, folderName: null, updatedAt: Date.now() } : r,
        ),
        customFolders: state.customFolders.filter(f => f !== folderName),
      })),

      addCustomFolder: (name) => set(state => ({
        customFolders: [...new Set([...state.customFolders, name])],
      })),

      removeCustomFolder: (name) => set(state => ({
        customFolders: state.customFolders.filter(f => f !== name),
      })),

      upsertFSDs: (records) => set(state => {
        const next = new Map(state.fsds.map(r => [r.id, r]))
        records.forEach(incoming => {
          const local = next.get(incoming.id)
          if (!local) {
            next.set(incoming.id, incoming)
          } else {
            next.set(incoming.id, incoming.updatedAt > local.updatedAt
              ? { ...local, ...incoming }
              : { ...incoming, ...local },
            )
          }
        })
        return { fsds: Array.from(next.values()).sort((a, b) => b.createdAt - a.createdAt) }
      }),

      clearFsds: () => set({ fsds: [], customFolders: [] }),
    }),
    {
      name: 'fi-generated-fsds',
      version: 1,
    },
  ),
)
