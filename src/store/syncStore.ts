import { create } from 'zustand'

interface SyncState {
  isSyncing: boolean
  lastSyncedAt: number | null
  setSyncing: (syncing: boolean) => void
  setLastSynced: (timestamp: number) => void
}

export const useSyncStore = create<SyncState>((set) => ({
  isSyncing: false,
  lastSyncedAt: null,
  setSyncing: (syncing) => set({ isSyncing: syncing }),
  setLastSynced: (timestamp) => set({ lastSyncedAt: timestamp })
}))
