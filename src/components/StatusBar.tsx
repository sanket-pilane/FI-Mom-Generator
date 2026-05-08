import { useState, useEffect } from 'react'
import { ClipboardList, FileText, Mic2, Square, Timer } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranscriptStore } from '../store/transcriptStore'
import { saveCurrentTranscript } from '../utils/saveTranscript'

interface Props {
  onStop: () => void
  onGenerateMOM: () => void
}

export function StatusBar({ onStop, onGenerateMOM }: Props) {
  const { isRecording, meetingStartTime, repairStatus } = useTranscriptStore()
  const hasSegments = useTranscriptStore(s => s.segments.length > 0)
  const hasTranscriptContent = useTranscriptStore(s => s.segments.length > 0 || s.interimText.trim().length > 0)
  const [elapsed, setElapsed] = useState('00:00')
  const [audioLevels, setAudioLevels] = useState<{ mic: number; system: number; outputs: number } | null>(null)

  const handleSave = async () => {
    try {
      await saveCurrentTranscript()
    } catch (err) {
      if (err !== 'Save cancelled') {
        console.error('Save failed:', err)
        alert('Failed to save transcript. Check the console for details.')
      }
    }
  }

  useEffect(() => {
    if (!isRecording || !meetingStartTime) return
    const timer = setInterval(() => {
      const secs = Math.floor((Date.now() - meetingStartTime) / 1000)
      const m = String(Math.floor(secs / 60)).padStart(2, '0')
      const s = String(secs % 60).padStart(2, '0')
      setElapsed(`${m}:${s}`)
    }, 1000)
    return () => clearInterval(timer)
  }, [isRecording, meetingStartTime])

  useEffect(() => {
    let unlisten: (() => void) | undefined

    Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/event'),
    ]).then(([{ isTauri }, { listen }]) => {
      if (!isTauri()) return
      listen<string>('audio-levels', event => {
        try {
          setAudioLevels(JSON.parse(event.payload))
        } catch {
          setAudioLevels(null)
        }
      }).then(fn => { unlisten = fn })
    })

    return () => unlisten?.()
  }, [])

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/95 px-5 py-3 shadow-sm">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-sm">
          <Mic2 className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="text-base font-semibold leading-tight text-foreground">FI MOM</div>
          <div className="text-xs text-muted-foreground">Live meeting transcript</div>
        </div>
        {isRecording && (
          <Badge className="flex shrink-0 items-center gap-1.5 border-red-200 bg-red-50 text-red-700 hover:bg-red-50">
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
            Recording
          </Badge>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
        {isRecording && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-sm font-medium text-foreground">
            <Timer className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="font-mono">{elapsed}</span>
          </span>
        )}
        {isRecording && audioLevels && (
          <span
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground"
            title={`${audioLevels.outputs} speaker output device(s) monitored`}
          >
            <span>Mic {formatLevel(audioLevels.mic)}</span>
            <span className={audioLevels.system > 0.003 ? 'text-emerald-600' : 'text-destructive'}>
              System {formatLevel(audioLevels.system)}
            </span>
          </span>
        )}
        {isRecording && <RepairStatusIndicator status={repairStatus} />}
        {hasTranscriptContent && (
          <Button variant="outline" size="sm" onClick={handleSave}>
            <FileText className="w-4 h-4 mr-1.5" />
            Save Transcript
          </Button>
        )}
        {!isRecording && hasSegments && (
          <Button size="sm" onClick={onGenerateMOM}>
            <ClipboardList className="w-4 h-4 mr-1.5" />
            Generate MOM
          </Button>
        )}
        {isRecording && (
          <Button variant="destructive" size="sm" onClick={onStop}>
            <Square className="h-3.5 w-3.5 mr-1.5" />
            Stop Recording
          </Button>
        )}
      </div>
    </div>
  )
}

function formatLevel(value: number) {
  return `${Math.min(99, Math.round(value * 300))}%`
}

function RepairStatusIndicator({ status }: { status: 'idle' | 'repairing' | 'allClear' }) {
  const label = status === 'repairing' ? 'Repairing...' : status === 'allClear' ? 'All clear' : 'Repair idle'
  const dotClass = status === 'repairing'
    ? 'bg-yellow-400 animate-pulse'
    : status === 'allClear'
      ? 'bg-emerald-500'
      : 'bg-slate-400'

  return (
    <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground">
      <span className={`h-2 w-2 rounded-full ${dotClass}`} />
      {label}
    </span>
  )
}
