import { useMeetingStore } from '../store/meetingStore'
import { useMOMArchiveStore } from '../store/momArchiveStore'
import { useFSDArchiveStore } from '../store/fsdArchiveStore'
import { saveMeetingToCloud } from './cloudMeetings'
import { saveGeneratedMOMToCloud } from './cloudMoms'
import { saveFSDToCloud } from './cloudFsds'

let isSyncing = false

export async function triggerSync() {
  if (isSyncing) return
  if (!navigator.onLine) return

  isSyncing = true
  console.log('[SyncEngine] Starting offline sync check...')

  try {
    // 1. Sync Meetings
    const meetings = useMeetingStore.getState().meetings
    const failedMeetings = meetings.filter(
      (m) => m.cloudSyncStatus === 'failed' || m.cloudSyncStatus === 'pending'
    )

    for (const meeting of failedMeetings) {
      try {
        console.log(`[SyncEngine] Syncing meeting: ${meeting.title} (${meeting.id})`)
        useMeetingStore.getState().updateMeeting(meeting.id, { cloudSyncStatus: 'pending' })
        const result = await saveMeetingToCloud(meeting)
        if (result.status === 'synced') {
          useMeetingStore.getState().updateMeeting(meeting.id, {
            cloudSyncStatus: 'synced',
            cloudId: result.cloudId,
            cloudSyncError: undefined,
          })
        } else if (result.status === 'skipped') {
          useMeetingStore.getState().updateMeeting(meeting.id, {
            cloudSyncStatus: 'skipped',
            cloudSyncError: result.reason,
          })
        }
      } catch (err: any) {
        console.error(`[SyncEngine] Failed syncing meeting ${meeting.id}:`, err)
        useMeetingStore.getState().updateMeeting(meeting.id, {
          cloudSyncStatus: 'failed',
          cloudSyncError: err.message || String(err),
        })
      }
    }

    // 2. Sync MOMs
    const moms = useMOMArchiveStore.getState().moms
    const failedMoms = moms.filter(
      (m) => m.cloudSyncStatus === 'failed' || m.cloudSyncStatus === 'pending'
    )

    for (const mom of failedMoms) {
      try {
        console.log(`[SyncEngine] Syncing MOM: ${mom.title} (${mom.id})`)
        useMOMArchiveStore.getState().updateGeneratedMOMRecord(mom.id, { cloudSyncStatus: 'pending' })
        const result = await saveGeneratedMOMToCloud(mom)
        if (result.status === 'synced') {
          useMOMArchiveStore.getState().updateGeneratedMOMRecord(mom.id, {
            cloudSyncStatus: 'synced',
            cloudId: result.cloudId,
            cloudSyncError: undefined,
          })
        } else if (result.status === 'skipped') {
          useMOMArchiveStore.getState().updateGeneratedMOMRecord(mom.id, {
            cloudSyncStatus: 'skipped',
            cloudSyncError: result.reason,
          })
        }
      } catch (err: any) {
        console.error(`[SyncEngine] Failed syncing MOM ${mom.id}:`, err)
        useMOMArchiveStore.getState().updateGeneratedMOMRecord(mom.id, {
          cloudSyncStatus: 'failed',
          cloudSyncError: err.message || String(err),
        })
      }
    }

    // 3. Sync FSDs
    const fsds = useFSDArchiveStore.getState().fsds
    const failedFsds = fsds.filter(
      (f) => f.cloudSyncStatus === 'failed' || f.cloudSyncStatus === 'pending'
    )

    for (const fsd of failedFsds) {
      try {
        console.log(`[SyncEngine] Syncing FSD: ${fsd.title} (${fsd.id})`)
        useFSDArchiveStore.getState().updateFSDRecord(fsd.id, { cloudSyncStatus: 'pending' })
        const result = await saveFSDToCloud(fsd)
        if (result.status === 'synced') {
          useFSDArchiveStore.getState().updateFSDRecord(fsd.id, {
            cloudSyncStatus: 'synced',
            cloudId: result.cloudId,
            cloudSyncError: undefined,
          })
        } else if (result.status === 'skipped') {
          useFSDArchiveStore.getState().updateFSDRecord(fsd.id, {
            cloudSyncStatus: 'skipped',
            cloudSyncError: result.reason,
          })
        }
      } catch (err: any) {
        console.error(`[SyncEngine] Failed syncing FSD ${fsd.id}:`, err)
        useFSDArchiveStore.getState().updateFSDRecord(fsd.id, {
          cloudSyncStatus: 'failed',
          cloudSyncError: err.message || String(err),
        })
      }
    }
  } finally {
    isSyncing = false
  }
}

export function initializeSyncEngine() {
  window.addEventListener('online', triggerSync)
  // Run on startup
  triggerSync()
}
