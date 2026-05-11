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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <Video className="h-5 w-5 text-blue-500" />
            <h2 className="text-base font-semibold">{meeting.platform} meeting detected</h2>
          </div>
          <button onClick={onDismiss} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        {meeting.host && (
          <p className="mt-2 text-sm text-muted-foreground">
            Host: <span className="font-medium text-foreground">{meeting.host}</span>
          </p>
        )}

        {meeting.members.length > 0 && (
          <div className="mt-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users className="h-3.5 w-3.5" />
              <span>{meeting.members.length} participants</span>
            </div>
            <ul className="mt-1.5 max-h-32 overflow-y-auto space-y-1">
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
            className="flex-1 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            Start Recording
          </button>
          <button
            onClick={onDismiss}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  )
}
