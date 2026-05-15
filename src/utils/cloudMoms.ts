import { supabase } from '../lib/supabase'
import type { GeneratedMOMRecord } from '../store/momArchiveStore'
import type { GeneratedMOM } from './momFormatter'

interface CloudMOMRow {
  id: string
  title: string
  meeting_date: string | null
  mom_json: GeneratedMOM
  created_at: string
  updated_at: string
  user_id?: string | null
}

const tableName = import.meta.env.VITE_SUPABASE_MOMS_TABLE || 'fi_generated_moms'

export function isCloudMOMsConfigured() {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
}

export async function saveGeneratedMOMToCloud(record: GeneratedMOMRecord) {
  if (!isCloudMOMsConfigured()) {
    return { status: 'skipped' as const, reason: 'Supabase env vars are not configured.' }
  }

  const { data: { user } } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from(tableName)
    .upsert({
      id: record.id,
      title: record.title,
      meeting_date: record.meetingDate || null,
      mom_json: record.mom,
      created_at: new Date(record.createdAt).toISOString(),
      updated_at: new Date(record.updatedAt).toISOString(),
      user_id: user?.id ?? null,
    }, { onConflict: 'id' })
    .select()

  if (error) throw new Error(`Cloud MOM save failed: ${error.message}`)
  const rows = data as CloudMOMRow[]
  return { status: 'synced' as const, cloudId: rows[0]?.id ?? record.id }
}

export async function fetchCloudMOMs() {
  if (!isCloudMOMsConfigured()) return []

  const { data: { user } } = await supabase.auth.getUser()
  let query = supabase
    .from(tableName)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100)

  if (user?.id) {
    query = query.eq('user_id', user.id)
  }

  const { data, error } = await query
  if (error) throw new Error(`Cloud MOM fetch failed: ${error.message}`)
  return (data as CloudMOMRow[]).map(mapRowToRecord)
}

function mapRowToRecord(row: CloudMOMRow): GeneratedMOMRecord {
  const createdAt = Date.parse(row.created_at)
  const updatedAt = Date.parse(row.updated_at)
  return {
    id: row.id,
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
    title: row.title,
    meetingDate: row.meeting_date ?? '',
    cloudSyncStatus: 'synced',
    cloudId: row.id,
    mom: row.mom_json,
  }
}
