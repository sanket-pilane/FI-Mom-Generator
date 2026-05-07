import { useSettingsStore } from '../store/settingsStore'
import { useTranscriptStore } from '../store/transcriptStore'
import { formatTranscriptAsTxt } from './transcriptFormatter'

export async function saveCurrentTranscript() {
  const { segments, interimText, meetingStartTime } = useTranscriptStore.getState()
  const { defaultAttendees } = useSettingsStore.getState()

  if (segments.length === 0 && !interimText.trim()) return false

  let content = formatTranscriptAsTxt(segments, meetingStartTime, defaultAttendees)
  if (interimText.trim()) {
    content += `\n\n[Current interim text]\n${interimText.trim()}\n`
  }
  const { invoke, isTauri } = await import('@tauri-apps/api/core')

  if (isTauri()) {
    const savedPath = await invoke<string>('save_transcript', { content })
    console.log('Transcript saved to:', savedPath)
    return savedPath
  } else {
    const blob = new Blob([content], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `transcript-${Date.now()}.txt`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    return a.download
  }
}
