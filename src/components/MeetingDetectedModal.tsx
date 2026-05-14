import { Users, Video, X } from 'lucide-react'

export interface MeetingMember {
  name: string
  email: string | null
}

export interface MeetingDetectedPayload {
  platform: string
  meetingUrl: string
  meetingId: string
  host: string | null
  members: MeetingMember[]
  detectedAt: string
  tabId: number
}

interface Props {
  meeting: MeetingDetectedPayload
  onStart: () => void
  onDismiss: () => void
}

export function MeetingDetectedModal({ meeting, onStart, onDismiss }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md motion-safe:animate-in motion-safe:fade-in">
      <div className="premium-glass w-full max-w-md px-6 py-6 motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-2">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,rgba(59,130,246,0.28),rgba(45,212,191,0.2))] text-sky-300">
              <Video className="h-5 w-5" />
            </div>
            <div>
              <h2 className="panel-title text-base font-semibold">{meeting.platform} meeting detected</h2>
              <p className="text-xs text-muted-foreground">Ready to capture transcript and AI notes.</p>
            </div>
          </div>
          <button onClick={onDismiss} className="rounded-xl p-2 text-muted-foreground transition hover:bg-muted/60 hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        {meeting.host && (
          <p className="mt-2 text-sm text-muted-foreground">
            Host: <span className="font-medium text-foreground">{meeting.host}</span>
          </p>
        )}

        {meeting.members.length > 0 && (
          <div className="surface-panel mt-4 rounded-2xl p-4">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users className="h-3.5 w-3.5" />
              <span>{meeting.members.length} participants</span>
            </div>
            <ul className="mt-2 max-h-32 overflow-y-auto space-y-1.5">
              {meeting.members.map((m, i) => (
                <li key={i} className="text-sm">
                  {m.name}
                  {m.email && <span className="text-muted-foreground"> ({m.email})</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-5 flex gap-2">
          <button
            onClick={onStart}
            className="flex-1 rounded-2xl border border-primary/30 bg-[linear-gradient(135deg,rgba(59,130,246,0.9),rgba(139,92,246,0.92))] px-4 py-2.5 text-sm font-medium text-white shadow-soft transition hover:-translate-y-px hover:opacity-95"
          >
            Start Recording
          </button>
          <button
            onClick={onDismiss}
            className="rounded-2xl border border-border/60 bg-card/55 px-4 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-muted/70 hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  )
}
