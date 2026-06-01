import { useMeetingStore } from '../store/meetingStore'
import { useMOMArchiveStore } from '../store/momArchiveStore'
import { useFSDArchiveStore } from '../store/fsdArchiveStore'
import { useSyncStore } from '../store/syncStore'
import { saveMeetingToCloud, fetchCloudMeetings } from './cloudMeetings'
import { saveGeneratedMOMToCloud, fetchCloudMOMs } from './cloudMoms'
import { saveFSDToCloud, fetchCloudFSDs } from './cloudFsds'
import { useScheduledMeetingStore } from '../store/scheduledMeetingStore'
import { supabase } from '../lib/supabase'

let isSyncing = false

export async function triggerSync() {
  if (isSyncing) return
  if (!navigator.onLine) return

  // Prevent sync run if there's no authenticated session yet
  let userId = ''
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      console.log('[SyncEngine] No authenticated user session, skipping sync.')
      return
    }
    userId = user.id
  } catch (err) {
    console.warn('[SyncEngine] Failed to retrieve user session, skipping sync:', err)
    return
  }

  isSyncing = true
  useSyncStore.getState().setSyncing(true)
  console.log('[SyncEngine] Starting synchronization cycle (Push & Pull)...')

  try {
    // ─── PART 1: PUSH LOCAL CHANGES TO CLOUD ───
    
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

    // 4. Sync Scheduled Meetings
    try {
      console.log('[SyncEngine] Syncing scheduled meetings to cloud...')
      await useScheduledMeetingStore.getState().syncToSupabase(userId)
    } catch (err) {
      console.error('[SyncEngine] Failed syncing scheduled meetings:', err)
    }

    // ─── PART 2: PULL REMOTE RECORDS FROM CLOUD TO CLIENT ───
    console.log('[SyncEngine] Pulling fresh meetings, MOMs, FSDs, and scheduled meetings from Supabase cloud...')
    
    try {
      const fetchedMeetings = await fetchCloudMeetings()
      if (fetchedMeetings && fetchedMeetings.length > 0) {
        useMeetingStore.getState().upsertMeetings(fetchedMeetings)
        console.log(`[SyncEngine] Upserted ${fetchedMeetings.length} meetings from cloud.`)
      }
    } catch (err) {
      console.error('[SyncEngine] Failed pulling meetings:', err)
    }

    try {
      await useScheduledMeetingStore.getState().fetchFromSupabase(userId)
      console.log('[SyncEngine] Pulled scheduled meetings from cloud.')
    } catch (err) {
      console.error('[SyncEngine] Failed pulling scheduled meetings:', err)
    }

    try {
      const fetchedMoms = await fetchCloudMOMs()
      if (fetchedMoms && fetchedMoms.length > 0) {
        useMOMArchiveStore.getState().upsertGeneratedMOMs(fetchedMoms)
        console.log(`[SyncEngine] Upserted ${fetchedMoms.length} MOMs from cloud.`)
      }
    } catch (err) {
      console.error('[SyncEngine] Failed pulling MOMs:', err)
    }

    try {
      const fetchedFsds = await fetchCloudFSDs()
      if (fetchedFsds && fetchedFsds.length > 0) {
        useFSDArchiveStore.getState().upsertFSDs(fetchedFsds)
        console.log(`[SyncEngine] Upserted ${fetchedFsds.length} FSDs from cloud.`)
      }
    } catch (err) {
      console.error('[SyncEngine] Failed pulling FSDs:', err)
    }

    useSyncStore.getState().setLastSynced(Date.now())
  } finally {
    isSyncing = false
    useSyncStore.getState().setSyncing(false)
  }
}

export function initializeSyncEngine() {
  window.addEventListener('online', triggerSync)
  // Wait 2 minutes before running initial sync on startup
  setTimeout(() => {
    triggerSync()
  }, 120000)
}
