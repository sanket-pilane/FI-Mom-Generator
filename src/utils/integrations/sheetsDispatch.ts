// Manually triggered push to Google Sheets.
// Builds a rich multi-tab payload from the generated MOM + transcript + notes:
//   - Standups       (per-attendee: yesterday, today, blockers, notes, task count)
//   - Action Items   (per task: task, owner, group, priority, due_date, status)
//   - Decisions      (per decision: decision, decided_by, rationale)
//   - Key Discussions (per topic: topic, summary, outcome)
//   - Notes          (per user-captured note: time, source, attendee, text)

import { toast } from 'sonner'
import { pushToSheet, type SheetsConfig, type SheetTab } from './sheetsAdapter'
import { parseStandupFromTranscript, type StandupEntry } from './standupParser'
import { useSettingsStore } from '../../store/settingsStore'
import type { GeneratedMOM } from '../momFormatter'
import type { MeetingNote } from '../../store/transcriptStore'

export interface ManualPushInput {
  meetingId: string
  meetingTitle: string
  transcriptText: string
  startedAt: number | null
  endedAt: number
  mom: GeneratedMOM
  notes: MeetingNote[]
}

export interface ManualPushResult {
  ok: boolean
  error?: string
  rowCount?: number
}

const TAB = {
  STANDUPS: 'Standups',
  ACTION_ITEMS: 'Action Items',
  DECISIONS: 'Decisions',
  DISCUSSIONS: 'Key Discussions',
  NOTES: 'Notes',
} as const

export async function pushMeetingToSheets(input: ManualPushInput): Promise<ManualPushResult> {
  const integ = useSettingsStore.getState().sheetsIntegration

  if (!integ.enabled) {
    toast.error('Sheets integration disabled', { description: 'Enable it in Settings → Integrations.' })
    return { ok: false, error: 'disabled' }
  }
  if (!integ.webAppUrl.trim()) {
    toast.error('Web App URL not set', { description: 'Add your Apps Script Web App URL in Settings → Integrations.' })
    return { ok: false, error: 'no-url' }
  }

  const config: SheetsConfig = {
    webAppUrl: integ.webAppUrl,
    hmacSecret: integ.hmacSecret,
  }

  const pendingToastId = toast.loading('Building payload for Google Sheets...')

  try {
    const date = formatDate(input.endedAt)
    const meetingTitle = input.meetingTitle || input.mom.metadata.title || 'Untitled Meeting'
    const meetingId = input.meetingId
    const attendeeNames = input.mom.metadata.attendees.map(a => a.name).filter(Boolean)

    // 1. Parse standup data from transcript, constrained by known attendees
    toast.loading('Extracting standup data...', { id: pendingToastId })
    const standup = attendeeNames.length > 0
      ? await parseStandupFromTranscript(input.transcriptText, input.endedAt, attendeeNames)
      : { date, entries: [] as StandupEntry[] }

    // 2. Count action items per owner for the Standups tab
    const taskCountByOwner = countActionsByOwner(input.mom.action_items.map(a => a.owner))

    // 3. Build sheets
    const sheets: SheetTab[] = []

    // ── Standups ──
    if (standup.entries.length > 0) {
      sheets.push({
        tab: TAB.STANDUPS,
        rows: standup.entries.map(entry => ({
          date,
          meeting_title: meetingTitle,
          attendee: entry.attendee,
          yesterday: entry.yesterday,
          today: entry.today,
          blockers: entry.blockers,
          notes: entry.notes,
          tasks_count: taskCountByOwner.get(entry.attendee.toLowerCase()) ?? 0,
          meeting_id: meetingId,
        })),
      })
    }

    // ── Action Items ──
    if (input.mom.action_items.length > 0) {
      sheets.push({
        tab: TAB.ACTION_ITEMS,
        rows: input.mom.action_items.map((item, i) => ({
          date,
          meeting_title: meetingTitle,
          serial: item.serial || i + 1,
          task: item.task,
          owner: item.owner || '—',
          group: item.group || '—',
          priority: item.priority || 'Medium',
          due_date: item.due_date || '—',
          status: 'Open',
          meeting_id: meetingId,
        })),
      })
    }

    // ── Decisions ──
    if (input.mom.decisions.length > 0) {
      sheets.push({
        tab: TAB.DECISIONS,
        rows: input.mom.decisions.map(d => ({
          date,
          meeting_title: meetingTitle,
          decision: d.decision,
          decided_by: d.decided_by || '—',
          rationale: d.rationale || '—',
          meeting_id: meetingId,
        })),
      })
    }

    // ── Key Discussions ──
    if (input.mom.key_discussions.length > 0) {
      sheets.push({
        tab: TAB.DISCUSSIONS,
        rows: input.mom.key_discussions.map(k => ({
          date,
          meeting_title: meetingTitle,
          topic: k.topic,
          summary: k.summary || '—',
          outcome: k.outcome || '—',
          meeting_id: meetingId,
        })),
      })
    }

    // ── Notes (from transcriptStore.notes) ──
    if (input.notes.length > 0) {
      sheets.push({
        tab: TAB.NOTES,
        rows: input.notes.map(note => ({
          date,
          meeting_title: meetingTitle,
          time: new Date(note.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          source: note.source === 'extension' ? 'Extension' : 'In-app',
          note: note.text,
          meeting_id: meetingId,
        })),
      })
    }

    if (sheets.length === 0) {
      toast.dismiss(pendingToastId)
      toast.warning('Nothing to push', { description: 'No standup data, action items, decisions, discussions, or notes found.' })
      return { ok: false, error: 'no-data' }
    }

    toast.loading(`Pushing ${sheets.length} tab${sheets.length === 1 ? '' : 's'} to Google Sheets...`, { id: pendingToastId })
    const result = await pushToSheet({ sheets, meetingId }, config)
    toast.dismiss(pendingToastId)

    if (result.ok) {
      const totalRows = sheets.reduce((sum, s) => sum + s.rows.length, 0)
      toast.success('Pushed to Google Sheets', {
        description: `${totalRows} row${totalRows === 1 ? '' : 's'} across ${sheets.length} tab${sheets.length === 1 ? '' : 's'}: ${sheets.map(s => s.tab).join(', ')}`,
      })
      return { ok: true, rowCount: totalRows }
    }

    toast.error('Sheets push failed', { description: [result.error, result.details].filter(Boolean).join(' — ') })
    return { ok: false, error: result.error }
  } catch (err) {
    toast.dismiss(pendingToastId)
    console.error('[sheetsDispatch] Unexpected error:', err)
    toast.error('Sheets push failed', { description: err instanceof Error ? err.message : String(err) })
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

function countActionsByOwner(owners: string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const owner of owners) {
    if (!owner) continue
    // Handle "Name1/Name2" joint ownership
    for (const name of owner.split('/').map(n => n.trim().toLowerCase()).filter(Boolean)) {
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return counts
}

function formatDate(timestamp: number): string {
  const d = new Date(timestamp)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
