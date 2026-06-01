import type { MeetingRecord } from '../store/meetingStore'
import type { TranscriptSegment } from '../store/transcriptStore'
import { buildLocalSummary } from './meetingAi'
import { formatMeetingRecord } from './meetingFiles'
import { supabase } from '../lib/supabase'

interface CloudMeetingRow {
  id: string
  title: string
  file_name: string
  transcript_text: string
  created_at: string
  started_at: string | null
  ended_at: string
  duration_seconds: number
  speakers: string[]
  summary: MeetingRecord['summary'] | null
  segments: TranscriptSegment[]
  interim_text: string | null
  user_id?: string | null
}

const tableName = import.meta.env.VITE_SUPABASE_MEETINGS_TABLE || 'mom_ai_meetings'

export function isCloudMeetingsConfigured() {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
}

export async function saveMeetingToCloud(record: MeetingRecord) {
  if (!isCloudMeetingsConfigured()) {
    return { status: 'skipped' as const, reason: 'Supabase env vars are not configured.' }
  }

  const transcriptText = record.transcriptText || formatMeetingRecord(record)
  const { data: { user } } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from(tableName)
    .upsert({
      id: record.id,
      title: record.title,
      file_name: record.fileName,
      transcript_text: transcriptText,
      created_at: new Date(record.createdAt).toISOString(),
      started_at: record.startedAt ? new Date(record.startedAt).toISOString() : null,
      ended_at: new Date(record.endedAt).toISOString(),
      duration_seconds: record.durationSeconds,
      speakers: record.speakers,
      summary: record.summary ?? buildLocalSummary(record.segments),
      segments: record.segments,
      interim_text: record.interimText,
      user_id: user?.id ?? null,
    }, { onConflict: 'id' })
    .select()

  if (error) throw new Error(`Cloud meeting save failed: ${error.message}`)
  
  const rows = data as CloudMeetingRow[]
  return { status: 'synced' as const, cloudId: rows[0]?.id ?? record.id, transcriptText }
}

export async function deleteCloudMeeting(id: string) {
  if (!isCloudMeetingsConfigured()) return
  
  const { error } = await supabase
    .from(tableName)
    .delete()
    .eq('id', id)
    
  if (error) {
    console.error(`[CloudMeetings] Failed to delete meeting ${id} from cloud:`, error.message)
  } else {
    console.log(`[CloudMeetings] Successfully deleted meeting ${id} from cloud.`)
  }
}

export async function fetchCloudMeetings() {
  if (!isCloudMeetingsConfigured()) return []

  const { data: { user } } = await supabase.auth.getUser()
  let query = supabase
    .from(tableName)
    .select('*')
    .order('started_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(100)

  if (user?.id) {
    query = query.eq('user_id', user.id)
  }

  const { data, error } = await query
  if (error) throw new Error(`Cloud meetings fetch failed: ${error.message}`)

  const rows = data as CloudMeetingRow[]
  return rows.map(mapRowToMeeting)
}

function mapRowToMeeting(row: CloudMeetingRow): MeetingRecord {
  const segments = Array.isArray(row.segments) ? row.segments : []
  const createdAt = Date.parse(row.created_at)
  const startedAt = row.started_at ? Date.parse(row.started_at) : null
  const endedAt = Date.parse(row.ended_at)

  const cloudSyncedAt = Date.now()
  return {
    id: row.id,
    title: row.title,
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
    updatedAt: Number.isFinite(endedAt) ? endedAt : Date.now(),
    startedAt: startedAt && Number.isFinite(startedAt) ? startedAt : null,
    endedAt: Number.isFinite(endedAt) ? endedAt : Date.now(),
    durationSeconds: row.duration_seconds ?? 0,
    fileName: row.file_name,
    cloudId: row.id,
    cloudSyncedAt,
    cloudSyncStatus: 'synced',
    transcriptText: row.transcript_text,
    summary: row.summary ?? buildLocalSummary(segments),
    segments,
    interimText: row.interim_text ?? '',
    speakers: Array.isArray(row.speakers) ? row.speakers : Array.from(new Set(segments.map(segment => segment.speakerName))),
  }
}
