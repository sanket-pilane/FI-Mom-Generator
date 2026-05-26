import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { PremiumSelect } from './ui/premium-select'
import { AlarmClock, Briefcase, GitBranch, Users, BookOpen, Loader2, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSettingsStore } from '../store/settingsStore'
import { useThreadStore } from '../store/threadStore'
import type { MeetingType } from '../store/transcriptStore'
import type { BAContext } from '../store/baStore'
import { listUpcomingMeetings, getMeetingParticipants, type ZohoSession, parseZohoDate } from '../utils/zohoMeetingClient'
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

function formatMeetingTime(dateStr: string): string {
  try {
    const date = parseZohoDate(dateStr)
    const day = date.getDate().toString().padStart(2, '0')
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const month = months[date.getMonth()]
    let hours = date.getHours()
    const minutes = date.getMinutes().toString().padStart(2, '0')
    const ampm = hours >= 12 ? 'PM' : 'AM'
    hours = hours % 12
    hours = hours ? hours : 12
    const hrStr = hours.toString().padStart(2, '0')
    return `${day} ${month}, ${hrStr}:${minutes} ${ampm}`
  } catch (e) {
    return dateStr
  }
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

  // Zoho Meeting states
  const [zohoMeetings, setZohoMeetings] = useState<ZohoSession[]>([])
  const [selectedMeetingKey, setSelectedMeetingKey] = useState<string>('')
  const [loadingMeetings, setLoadingMeetings] = useState(false)
  const [loadingParticipants, setLoadingParticipants] = useState(false)
  const [zohoError, setZohoError] = useState(false)
  const [joinLink, setJoinLink] = useState('')
  const [participantsCount, setParticipantsCount] = useState<number | null>(null)

  useEffect(() => {
    if (!open || !settings.zohoZsoid) {
      setZohoMeetings([])
      setSelectedMeetingKey('')
      setJoinLink('')
      setParticipantsCount(null)
      setZohoError(false)
      return
    }

    const fetchMeetings = async () => {
      setLoadingMeetings(true)
      setZohoError(false)
      try {
        const meetings = await listUpcomingMeetings(settings.zohoZsoid)
        setZohoMeetings(meetings)
      } catch (err) {
        console.error('[FI-MOM Zoho] Failed to list upcoming meetings:', err)
        setZohoError(true)
      } finally {
        setLoadingMeetings(false)
      }
    }

    fetchMeetings()
  }, [open, settings.zohoZsoid])

  const handleMeetingChange = async (key: string) => {
    setSelectedMeetingKey(key)
    if (!key) {
      setJoinLink('')
      setParticipantsCount(null)
      setTopic('')
      setAttendees(settings.defaultAttendees)
      return
    }

    const meeting = zohoMeetings.find(m => m.meetingKey === key)
    if (!meeting) return

    setTopic(meeting.topic)
    setJoinLink(meeting.joinLink)
    setLoadingParticipants(true)
    setParticipantsCount(null)

    try {
      const participants = await getMeetingParticipants(settings.zohoZsoid, key)
      const mapped = participants.map(p => ({
        name: p.name,
        role: p.role === 'presenter' ? 'Host' : 'Participant',
      }))
      setAttendees(mapped)
      setParticipantsCount(mapped.length)
    } catch (err) {
      console.error('[FI-MOM Zoho] Failed to fetch participants for meeting:', key, err)
    } finally {
      setLoadingParticipants(false)
    }
  }

  useEffect(() => {
    if (open) {
      setSelectedThreadId(activeThreadId)
    }
  }, [open, activeThreadId])

  useEffect(() => {
    if (open) {
      setTopic('')
      setAttendees(settings.defaultAttendees)
    }
  }, [open, settings.defaultAttendees])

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
      zohoMeetingJoinLink: joinLink || undefined,
    })
  }

  const isBA = meetingType === 'requirement_gathering'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("border-border/50 bg-card shadow-2xl rounded-2xl overflow-hidden p-0 gap-0", isBA ? 'max-w-2xl' : 'max-w-lg')}>
        {/* Header */}
        <div className="px-5 pt-4 pb-3">
          <DialogHeader className="p-0 space-y-0">
            <DialogTitle className="text-[13px] font-semibold text-foreground flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/10">
                <Users size={12} className="text-primary" />
              </div>
              Quick Setup
              <span className="text-muted-foreground/50 font-normal text-[11px] ml-auto">for best accuracy</span>
            </DialogTitle>
          </DialogHeader>

          {/* Meeting type — horizontal pills */}
          <div className="flex items-center gap-1.5 mt-3">
            {MEETING_TYPES.map(option => {
              const Icon = option.icon
              const selected = meetingType === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setMeetingType(option.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                    selected
                      ? 'bg-primary/15 text-primary dark:text-purple-300 shadow-sm'
                      : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground/80'
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {option.shortLabel}
                </button>
              )
            })}
          </div>
        </div>

        {/* Divider */}
        <div className="h-px bg-border/40" />

        {/* Scrollable body */}
        <div className="max-h-[min(55vh,420px)] overflow-y-auto px-5 py-3 space-y-3">

          {/* BA context — only for requirement_gathering */}
          {isBA && (
            <div className="rounded-lg border border-primary/15 bg-primary/[0.02] p-3 space-y-2 dark:bg-primary/5">
              <div className="flex items-center gap-1.5 mb-1">
                <BookOpen className="h-3 w-3 text-primary" />
                <span className="text-[10px] font-semibold text-primary dark:text-purple-300 uppercase tracking-wider">BA Context</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider mb-1 block">Project</Label>
                  <Input
                    placeholder="e.g. Loan Portal"
                    value={baContext.projectName}
                    onChange={e => setBAContext(c => ({ ...c, projectName: e.target.value }))}
                    className="h-7 text-[11px] rounded-md bg-background/50"
                  />
                </div>
                <div>
                  <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider mb-1 block">Client</Label>
                  <Input
                    placeholder="e.g. HDFC Bank"
                    value={baContext.clientName}
                    onChange={e => setBAContext(c => ({ ...c, clientName: e.target.value }))}
                    className="h-7 text-[11px] rounded-md bg-background/50"
                  />
                </div>
              </div>
              <div>
                <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider mb-1 block">Module / Feature</Label>
                <Input
                  placeholder="e.g. User Onboarding, KYC Verification"
                  value={baContext.moduleDiscussed}
                  onChange={e => setBAContext(c => ({ ...c, moduleDiscussed: e.target.value }))}
                  className="h-7 text-[11px] rounded-md bg-background/50"
                />
              </div>
              <div>
                <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider mb-1 block">Agenda topics <span className="text-muted-foreground/50">(comma-separated)</span></Label>
                <Input
                  placeholder="e.g. Login flow, OTP verification"
                  value={baContext.agendaTopics}
                  onChange={e => setBAContext(c => ({ ...c, agendaTopics: e.target.value }))}
                  className="h-7 text-[11px] rounded-md bg-background/50"
                />
              </div>
              <div>
                <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider mb-1 block">Known requirements <span className="text-muted-foreground/50">(optional)</span></Label>
                <textarea
                  placeholder="Paste any pre-documented requirements…"
                  value={baContext.knownRequirements}
                  onChange={e => setBAContext(c => ({ ...c, knownRequirements: e.target.value }))}
                  rows={2}
                  className="w-full resize-none rounded-md border border-border/40 bg-background/50 px-2.5 py-1.5 text-[11px] outline-none focus:border-primary/40 focus:ring-1 focus:ring-primary/20 text-foreground placeholder:text-muted-foreground/50"
                />
              </div>
            </div>
          )}

          {/* Zoho import — inline */}
          {settings.zohoZsoid && !zohoError && (
            <div className="space-y-1.5">
              <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider">Import from Zoho</Label>
              {loadingMeetings ? (
                <div className="flex items-center gap-1.5 text-[11px] text-primary font-medium">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Fetching meetings…
                </div>
              ) : (
                <div className="space-y-1.5">
                  <PremiumSelect
                    value={selectedMeetingKey}
                    onChange={e => handleMeetingChange(e.target.value)}
                    placeholder="Select a meeting (optional)"
                    size="sm"
                  >
                    <option value="">Select a meeting (optional)</option>
                    {zohoMeetings.map(m => (
                      <option key={m.meetingKey} value={m.meetingKey}>
                        {m.topic} — {formatMeetingTime(m.startTime)}
                      </option>
                    ))}
                  </PremiumSelect>

                  {loadingParticipants && (
                    <div className="flex items-center gap-1.5 text-[10px] text-primary font-medium">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Importing participants…
                    </div>
                  )}

                  {participantsCount !== null && (
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                      <Check className="h-3 w-3 shrink-0" />
                      {participantsCount} participants imported
                    </div>
                  )}

                  {joinLink && (
                    <Input
                      id="zoho-join-link"
                      value={joinLink}
                      readOnly
                      className="h-6 bg-muted/30 text-[10px] font-mono text-muted-foreground focus-visible:ring-0 cursor-default rounded-md"
                      onClick={e => (e.target as HTMLInputElement).select()}
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* Attendees */}
          <div className="space-y-1.5">
            <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider">Attendees</Label>
            <div className="flex gap-1.5">
              <Input
                placeholder="Name"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addAttendee() } }}
                className="flex-1 h-7 text-[11px] rounded-md"
              />
              <Input
                placeholder="Role"
                value={newRole}
                onChange={e => setNewRole(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addAttendee() } }}
                className="w-20 h-7 text-[11px] rounded-md"
              />
              <Button type="button" variant="outline" size="sm" onClick={addAttendee} className="h-7 rounded-md text-[10px] font-semibold px-2.5 border-border/50 hover:bg-muted/50">Add</Button>
            </div>

            {attendees.length > 0 && (
              <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto py-0.5">
                {attendees.map((a, i) => (
                  <Badge
                    key={i}
                    variant="secondary"
                    className="cursor-pointer rounded-full bg-muted/50 border border-border/30 text-foreground/70 hover:bg-rose-500/10 hover:text-rose-500 hover:border-rose-500/20 px-2 py-0 text-[9px] font-medium transition-colors gap-0.5 h-5"
                    onClick={() => setAttendees(attendees.filter((_, j) => j !== i))}
                    title="Click to remove"
                  >
                    {a.name}
                    {a.role && <span className="opacity-50 text-[8px]">· {a.role}</span>}
                    <span className="opacity-40 text-[8px] ml-0.5">×</span>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {/* Bottom 2-col: Topic + Thread */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider mb-1 block">Topic / Project</Label>
              <Input
                placeholder="e.g. Q4 FSD Review"
                value={topic}
                onChange={e => setTopic(e.target.value)}
                className="h-7 text-[11px] rounded-md"
              />
            </div>
            <div>
              <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider mb-1 block">Thread <span className="text-muted-foreground/40">(optional)</span></Label>
              <PremiumSelect
                value={selectedThreadId || ''}
                onChange={e => setSelectedThreadId(e.target.value || null)}
                placeholder="No Thread"
                size="sm"
              >
                <option value="">No Thread</option>
                {threads.map(t => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </PremiumSelect>
            </div>
          </div>

          {/* Domain terms */}
          <div>
            <Label className="text-[9px] font-medium text-muted-foreground uppercase tracking-wider mb-1 block">Domain terms <span className="text-muted-foreground/40">(comma-separated)</span></Label>
            <Input
              placeholder="FSD, BRD, KYC, NSDL"
              value={extraTerms}
              onChange={e => setExtraTerms(e.target.value)}
              className="h-7 text-[11px] rounded-md"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="h-px bg-border/40" />
        <div className="px-5 py-3 flex items-center justify-end gap-2">
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="h-7 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 rounded-lg px-3"
          >
            Skip
          </Button>
          <Button
            onClick={handleStart}
            className="h-7 px-4 bg-primary hover:bg-primary/90 text-primary-foreground text-[11px] font-semibold rounded-lg shadow-sm hover:shadow transition-all active:scale-[0.98]"
          >
            Start Recording
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
