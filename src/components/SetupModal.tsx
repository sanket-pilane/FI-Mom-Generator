import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { AlarmClock, Briefcase, GitBranch, Users, BookOpen } from 'lucide-react'
import { useSettingsStore } from '../store/settingsStore'
import { useThreadStore } from '../store/threadStore'
import type { MeetingType } from '../store/transcriptStore'
import type { BAContext } from '../store/baStore'

interface Props {
  open: boolean
  onOpenChange: (v: boolean) => void
  onStart: (data: any) => void
  initialAttendees?: Array<{ name: string; role?: string }>
}

interface MeetingTypeOption {
  id: MeetingType
  label: string
  shortLabel: string
  icon: React.ComponentType<{ className?: string }>
  description: string
}

const MEETING_TYPES: MeetingTypeOption[] = [
  { id: 'general', label: 'General Meeting', shortLabel: 'General', icon: Users, description: 'Standard MOM output' },
  { id: 'requirement_gathering', label: 'Requirement Gathering', shortLabel: 'BA Mode', icon: BookOpen, description: 'BA assistant + FSD' },
  { id: 'sprint_review', label: 'Sprint Review', shortLabel: 'Sprint', icon: GitBranch, description: 'Sprint review template' },
  { id: 'client_review', label: 'Client Review', shortLabel: 'Client', icon: Briefcase, description: 'Client review template' },
  { id: 'internal_standup', label: 'Internal Standup', shortLabel: 'Standup', icon: AlarmClock, description: 'Brief summary only' },
]

const EMPTY_BA_CONTEXT: BAContext = {
  projectName: '',
  clientName: '',
  moduleDiscussed: '',
  agendaTopics: '',
  knownRequirements: '',
}

export function SetupModal({ open, onOpenChange, onStart, initialAttendees = [] }: Props) {
  const settings = useSettingsStore()
  const { threads, activeThreadId, setActiveThreadId } = useThreadStore()
  const [meetingType, setMeetingType] = useState<MeetingType>('general')
  const [baContext, setBAContext] = useState<BAContext>(EMPTY_BA_CONTEXT)
  const [attendees, setAttendees] = useState(settings.defaultAttendees)
  const [topic, setTopic] = useState('')
  const [extraTerms, setExtraTerms] = useState(settings.domainTerms.join(', '))
  const [newName, setNewName] = useState('')
  const [newRole, setNewRole] = useState('')
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setSelectedThreadId(activeThreadId)
    }
  }, [open, activeThreadId])

  useEffect(() => {
    if (!open || initialAttendees.length === 0) return

    const existing = new Set(attendees.map(attendee => attendee.name.toLowerCase()))
    const incoming = initialAttendees
      .map(attendee => ({ name: attendee.name.trim(), role: attendee.role?.trim() || '' }))
      .filter(attendee => attendee.name && !existing.has(attendee.name.toLowerCase()))

    if (incoming.length > 0) {
      setAttendees(current => [...current, ...incoming])
    }
  }, [open, initialAttendees, attendees])

  // Reset BA context when switching away from requirement_gathering
  useEffect(() => {
    if (meetingType !== 'requirement_gathering') setBAContext(EMPTY_BA_CONTEXT)
  }, [meetingType])

  const addAttendee = () => {
    if (newName.trim()) {
      setAttendees([...attendees, { name: newName.trim(), role: newRole.trim() }])
      setNewName('')
      setNewRole('')
    }
  }

  const handleStart = () => {
    setActiveThreadId(selectedThreadId)
    const domainTerms = extraTerms.split(',').map(t => t.trim()).filter(Boolean)
    const keyterms = [
      ...attendees.map(a => a.name),
      ...domainTerms,
      ...(topic ? [topic] : []),
      ...(meetingType === 'requirement_gathering' && baContext.projectName ? [baContext.projectName] : []),
    ]
    onStart({
      attendees,
      keyterms,
      domainTerms,
      domainContext: topic || baContext.projectName || 'General Business',
      meetingType,
      baContext: meetingType === 'requirement_gathering' ? baContext : undefined,
    })
  }

  const isBA = meetingType === 'requirement_gathering'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={isBA ? 'max-w-lg' : 'max-w-md'}>
        <DialogHeader>
          <DialogTitle>Quick setup for best accuracy</DialogTitle>
          <p className="text-sm leading-6 text-muted-foreground">Add attendees and context so transcript repair and AI outputs stay grounded.</p>
        </DialogHeader>

        <div className="max-h-[min(72vh,600px)] space-y-4 overflow-y-auto py-2 pr-1">
          {/* Meeting type selector */}
          <div>
            <Label className="mb-2 block text-sm">Meeting type</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {MEETING_TYPES.map(option => {
                const Icon = option.icon
                const selected = meetingType === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setMeetingType(option.id)}
                    className={`group flex flex-col items-start gap-1.5 rounded-2xl border px-3 py-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                      selected
                        ? 'border-primary/60 bg-primary/10 shadow-[0_0_0_1px_hsl(var(--primary)/0.35)]'
                        : 'border-border/50 bg-card/40 hover:border-primary/30 hover:bg-primary/5'
                    }`}
                  >
                    <div className={`flex h-7 w-7 items-center justify-center rounded-xl transition-colors ${selected ? 'bg-primary/20 text-primary' : 'bg-muted/60 text-muted-foreground group-hover:text-primary/70'}`}>
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <div className={`text-[12px] font-semibold leading-none ${selected ? 'text-primary' : 'text-foreground/88'}`}>
                        {option.shortLabel}
                      </div>
                      <div className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                        {option.description}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* BA context fields — only shown for requirement_gathering */}
          {isBA && (
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <BookOpen className="h-3.5 w-3.5 text-primary" />
                <span className="text-[12px] font-semibold text-primary">BA Session Context</span>
                <span className="text-[10px] text-muted-foreground ml-auto">Used by live assistant + FSD</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="mb-1 block text-xs text-muted-foreground">Project name</Label>
                  <Input
                    placeholder="e.g. Loan Portal"
                    value={baContext.projectName}
                    onChange={e => setBAContext(c => ({ ...c, projectName: e.target.value }))}
                    className="h-8 text-sm"
                  />
                </div>
                <div>
                  <Label className="mb-1 block text-xs text-muted-foreground">Client name</Label>
                  <Input
                    placeholder="e.g. HDFC Bank"
                    value={baContext.clientName}
                    onChange={e => setBAContext(c => ({ ...c, clientName: e.target.value }))}
                    className="h-8 text-sm"
                  />
                </div>
              </div>
              <div>
                <Label className="mb-1 block text-xs text-muted-foreground">Module / feature being discussed</Label>
                <Input
                  placeholder="e.g. User Onboarding, KYC Verification"
                  value={baContext.moduleDiscussed}
                  onChange={e => setBAContext(c => ({ ...c, moduleDiscussed: e.target.value }))}
                  className="h-8 text-sm"
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs text-muted-foreground">Agenda topics to track (comma-separated)</Label>
                <Input
                  placeholder="e.g. Login flow, OTP verification, Document upload"
                  value={baContext.agendaTopics}
                  onChange={e => setBAContext(c => ({ ...c, agendaTopics: e.target.value }))}
                  className="h-8 text-sm"
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs text-muted-foreground">Known requirements already documented <span className="text-muted-foreground/60">(optional)</span></Label>
                <textarea
                  placeholder="Paste any pre-documented requirements here…"
                  value={baContext.knownRequirements}
                  onChange={e => setBAContext(c => ({ ...c, knownRequirements: e.target.value }))}
                  rows={3}
                  className="w-full resize-none rounded-xl border border-border/50 bg-background/60 px-3 py-2 text-sm outline-none focus:border-primary/50 placeholder:text-muted-foreground/50"
                />
              </div>
            </div>
          )}

          <div>
            <Label className="mb-2 block text-sm">Attendees today</Label>
            <div className="mb-3 flex gap-2">
              <Input placeholder="Name" value={newName} onChange={e => setNewName(e.target.value)} className="flex-1" />
              <Input placeholder="Role" value={newRole} onChange={e => setNewRole(e.target.value)} className="w-28" />
              <Button variant="outline" size="sm" onClick={addAttendee}>Add</Button>
            </div>
            <div className="surface-panel max-h-32 overflow-y-auto rounded-2xl p-3">
              <div className="flex flex-wrap gap-1.5">
                {attendees.map((a, i) => (
                  <Badge key={i} variant="secondary" className="cursor-pointer"
                    onClick={() => setAttendees(attendees.filter((_, j) => j !== i))}>
                    {a.name} {a.role && `- ${a.role}`} x
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <div>
            <Label className="mb-1 block text-sm">Topic / project name</Label>
            <Input placeholder="e.g. Q4 FSD Review" value={topic} onChange={e => setTopic(e.target.value)} />
          </div>

          <div>
            <Label className="mb-1 block text-sm">Meeting Thread (Optional)</Label>
            <select
              value={selectedThreadId || ''}
              onChange={e => setSelectedThreadId(e.target.value || null)}
              className="flex h-10 w-full rounded-xl border border-input bg-background/50 px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">-- No Thread --</option>
              {threads.map(t => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
          </div>

          <div>
            <Label className="mb-1 block text-sm">Domain terms (comma-separated)</Label>
            <Input placeholder="FSD, BRD, KYC, NSDL" value={extraTerms} onChange={e => setExtraTerms(e.target.value)} />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Skip & use defaults</Button>
          <Button onClick={handleStart}>Start Recording</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
