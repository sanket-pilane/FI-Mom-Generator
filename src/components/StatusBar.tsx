import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { ClipboardList, FileText, MicOff, Mic2, Square, Timer, Volume2, VolumeX, Trash2 } from 'lucide-react'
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

  const clearAll = useTranscriptStore(s => s.clearAll)
  const handleClear = () => {
    if (confirm("Are you sure you want to clear the current live transcript? This will delete all unsaved segments and notes.")) {
      clearAll()
      toast.success("Transcript cleared successfully")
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
        {/* Branded logo — same as sidebar */}
        <div className="flex flex-col gap-0.5">
          <div className="inline-flex self-start items-center gap-1.5 rounded-[20px] border border-[rgba(59,130,246,0.3)] bg-[rgba(59,130,246,0.12)] px-[10px] py-[3px]">
            <span className="h-[6px] w-[6px] rounded-full bg-[#3B82F6] brand-pulse-dot" />
            <span className="text-[9px] font-medium text-[#93C5FD] tracking-wide uppercase font-sans">AI-Powered</span>
          </div>
          <div className="flex flex-col leading-none">
            <div className="text-[17px] font-bold text-foreground font-heading leading-tight tracking-tight">
              Meeting<span className="text-[#3B82F6]">360</span>
            </div>
            <div className="text-[10px] text-[#475569] font-sans tracking-[0.05em] leading-normal uppercase">
              Live transcript
            </div>
          </div>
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
          <>
            <Button variant="outline" size="sm" onClick={handleSave}>
              <FileText className="w-4 h-4 mr-1.5" />
              Save Transcript
            </Button>
            {!isRecording && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleClear}
                className="border-red-500/20 bg-red-500/10 text-red-500 hover:bg-red-500/20 hover:text-red-500"
              >
                <Trash2 className="w-4 h-4 mr-1.5" />
                Clear
              </Button>
            )}
          </>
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
