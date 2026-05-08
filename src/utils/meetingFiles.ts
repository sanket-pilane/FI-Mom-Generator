import type { MeetingRecord } from '../store/meetingStore'
import type { MeetingSummary } from './meetingAi'

export function createMeetingTitle(startedAt: number | null, endedAt = Date.now()) {
  return `Meeting - ${formatMeetingStamp(startedAt ?? endedAt)}`
}

export function createMeetingFileName(startedAt: number | null, endedAt = Date.now()) {
  return `${createMeetingTitle(startedAt, endedAt).replace(/[^a-z0-9-]+/gi, '_')}.txt`
}

export async function saveMeetingFile(record: MeetingRecord) {
  const content = formatMeetingRecord(record)

  if ('__TAURI__' in window) {
    const { invoke } = await import('@tauri-apps/api/core')
    return invoke<string>('save_meeting_file', {
      fileName: record.fileName,
      content,
    })
  }

  return ''
}

export function formatMeetingRecord(record: MeetingRecord) {
  const lines: string[] = []
  lines.push(record.title)
  lines.push(`Started: ${record.startedAt ? new Date(record.startedAt).toLocaleString() : 'Unknown'}`)
  lines.push(`Ended  : ${new Date(record.endedAt).toLocaleString()}`)
  lines.push(`Duration: ${formatDuration(record.durationSeconds)}`)
  lines.push(`Speakers: ${record.speakers.length ? record.speakers.join(', ') : 'None detected'}`)
  lines.push('')

  if (record.summary) {
    appendSummary(lines, record.summary)
    lines.push('')
  }

  lines.push('Transcript')
  lines.push('==========')
  if (record.segments.length === 0 && !record.interimText.trim()) {
    lines.push('No transcript text was captured.')
  }

  record.segments.forEach(segment => {
    lines.push(`[${new Date(segment.timestamp).toLocaleTimeString()}] ${segment.speakerName}: ${segment.text}`)
  })

  if (record.interimText.trim()) {
    lines.push('')
    lines.push('[Interim text]')
    lines.push(record.interimText.trim())
  }

  return lines.join('\n')
}

function appendSummary(lines: string[], summary: MeetingSummary) {
  lines.push('Summary')
  lines.push('=======')
  appendList(lines, 'Key discussion', summary.keyDiscussion)
  appendList(lines, 'Decisions', summary.decisions)
  appendList(lines, 'Blockers', summary.blockers)
  appendList(lines, 'Next steps', summary.nextSteps)
}

function appendList(lines: string[], title: string, items: string[]) {
  lines.push('')
  lines.push(title)
  items.forEach(item => lines.push(`- ${item}`))
}

function formatMeetingStamp(value: number) {
  const date = new Date(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`
}

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`
}
