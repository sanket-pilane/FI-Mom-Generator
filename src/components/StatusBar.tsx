import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { ClipboardList, FileText, Mic2, MicOff, Square, Timer, Volume2, VolumeX } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranscriptStore } from '../store/transcriptStore'
import { saveCurrentTranscript } from '../utils/saveTranscript'

interface Props {
  onStop: () => void
  onGenerateMOM: () => void
  micMuted: boolean
  onToggleMicMuted: (muted: boolean) => void | Promise<void>
  systemMuted: boolean
  onToggleSystemMuted: (muted: boolean) => void | Promise<void>
}

export function StatusBar({
  onStop,
  onGenerateMOM,
  micMuted,
  onToggleMicMuted,
  systemMuted,
  onToggleSystemMuted,
}: Props) {
  const { isRecording, meetingStartTime, repairStatus } = useTranscriptStore()
  const hasSegments = useTranscriptStore(s => s.segments.length > 0)
  const hasTranscriptContent = useTranscriptStore(s => s.segments.length > 0 || s.interimText.trim().length > 0)
  const [elapsed, setElapsed] = useState('00:00')
  const [audioLevels, setAudioLevels] = useState<{
    mic: number
    system: number
    outputs: number
    mic_muted?: boolean
    system_muted?: boolean
  } | null>(null)

  const handleSave = async () => {
    try {
      await saveCurrentTranscript()
    } catch (err) {
      if (err !== 'Save cancelled') {
        console.error('Save failed:', err)
        toast.error('Failed to save transcript', { description: 'Check the console for details.' })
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
    <div className="glass flex flex-wrap items-center justify-between gap-4 border-b border-border/60 px-6 py-4 shadow-soft">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,rgba(45,212,191,0.88),rgba(139,92,246,0.94))] text-white shadow-soft">
          <Mic2 className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="panel-title text-base font-semibold leading-tight text-foreground">Meeting 360</div>
          <div className="text-xs text-muted-foreground">Live meeting transcript</div>
        </div>
        {isRecording && (
          <Badge className="flex shrink-0 items-center gap-1.5 border-red-500/20 bg-red-500/12 text-red-300 hover:bg-red-500/12">
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
            Recording
          </Badge>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5">
        {isRecording && (
          <span className="surface-subtle inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-foreground">
            <Timer className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="font-mono">{elapsed}</span>
          </span>
        )}
        {isRecording && (
          <Button
            variant={micMuted ? 'destructive' : 'outline'}
            size="sm"
            onClick={() => {
              onToggleMicMuted(!micMuted)
            }}
            title={micMuted ? 'Mic muted - system audio only' : 'Mute mic'}
            className={micMuted ? '' : 'border-secondary/35 bg-secondary/12 text-secondary-foreground hover:bg-secondary/20'}
          >
            {micMuted ? <MicOff className="h-3.5 w-3.5 mr-1.5" /> : <Mic2 className="h-3.5 w-3.5 mr-1.5" />}
            {micMuted ? 'Mic Muted' : 'Mute Mic'}
          </Button>
        )}
        {isRecording && (
          <Button
            variant={systemMuted ? 'destructive' : 'outline'}
            size="sm"
            onClick={() => {
              onToggleSystemMuted(!systemMuted)
            }}
            title={systemMuted ? 'System audio muted - microphone only' : 'Mute system audio'}
            className={systemMuted ? '' : 'border-secondary/35 bg-secondary/12 text-secondary-foreground hover:bg-secondary/20'}
          >
            {systemMuted ? <VolumeX className="h-3.5 w-3.5 mr-1.5" /> : <Volume2 className="h-3.5 w-3.5 mr-1.5" />}
            {systemMuted ? 'System Muted' : 'Mute System'}
          </Button>
        )}
        {isRecording && audioLevels && (
          <span
            className="surface-subtle inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-medium text-foreground"
            title={`${audioLevels.outputs} speaker output device(s) monitored`}
          >
            <span className={micMuted ? 'text-destructive' : audioLevels.mic_muted ? 'text-muted-foreground/60' : 'text-emerald-500'}>
              Mic {micMuted ? 'Muted' : audioLevels.mic_muted ? 'Silent' : formatLevel(audioLevels.mic)}
            </span>
            <span className={systemMuted ? 'text-destructive' : audioLevels.system_muted ? 'text-muted-foreground/60' : 'text-emerald-500'}>
              System {systemMuted ? 'Muted' : audioLevels.system_muted ? 'Silent' : formatLevel(audioLevels.system)}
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
    <span className="surface-subtle inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-foreground">
      <span className={`h-2 w-2 rounded-full ${dotClass}`} />
      {label}
    </span>
  )
}
