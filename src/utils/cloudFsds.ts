import { supabase } from '../lib/supabase'
import type { FSDRecord } from '../store/fsdArchiveStore'
import type { FSDDocument } from './baAi'

interface CloudFSDRow {
  id: string
  title: string
  folder_name: string | null
  fsd_json: FSDDocument
  created_at: string
  updated_at: string
  user_id?: string | null
}

const tableName = import.meta.env.VITE_SUPABASE_FSDS_TABLE || 'fi_generated_fsds'

export function isCloudFSDsConfigured() {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
}

export async function saveFSDToCloud(record: FSDRecord) {
  if (!isCloudFSDsConfigured()) {
    return { status: 'skipped' as const, reason: 'Supabase not configured.' }
  }

  const { data: { user } } = await supabase.auth.getUser()

  const { data, error } = await supabase
    .from(tableName)
    .upsert({
      id: record.id,
      title: record.title,
      folder_name: record.folderName ?? null,
      fsd_json: record.fsd,
      created_at: new Date(record.createdAt).toISOString(),
      updated_at: new Date(record.updatedAt).toISOString(),
      user_id: user?.id ?? null,
    }, { onConflict: 'id' })
    .select()

  if (error) throw new Error(`Cloud FSD save failed: ${error.message}`)
  const rows = data as CloudFSDRow[]
  return { status: 'synced' as const, cloudId: rows[0]?.id ?? record.id }
}

export async function fetchCloudFSDs(): Promise<FSDRecord[]> {
  if (!isCloudFSDsConfigured()) return []

  const { data: { user } } = await supabase.auth.getUser()
  let query = supabase
    .from(tableName)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)

  if (user?.id) {
    query = query.eq('user_id', user.id)
  }

  const { data, error } = await query
  if (error) throw new Error(`Cloud FSD fetch failed: ${error.message}`)
  return (data as CloudFSDRow[]).map(mapRowToRecord)
}

function mapRowToRecord(row: CloudFSDRow): FSDRecord {
  const createdAt = Date.parse(row.created_at)
  const updatedAt = Date.parse(row.updated_at)
  return {
    id: row.id,
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
    title: row.title,
    folderName: row.folder_name ?? null,
    cloudSyncStatus: 'synced',
    cloudId: row.id,
    fsd: row.fsd_json,
  }
}
