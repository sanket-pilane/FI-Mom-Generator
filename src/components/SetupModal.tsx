import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useSettingsStore } from '../store/settingsStore'

interface Props {
  open: boolean
  onOpenChange: (v: boolean) => void
  onStart: (data: any) => void
  initialAttendees?: Array<{ name: string; role?: string }>
}

export function SetupModal({ open, onOpenChange, onStart, initialAttendees = [] }: Props) {
  const settings = useSettingsStore()
  const [attendees, setAttendees] = useState(settings.defaultAttendees)
  const [topic, setTopic] = useState('')
  const [extraTerms, setExtraTerms] = useState(settings.domainTerms.join(', '))
  const [newName, setNewName] = useState('')
  const [newRole, setNewRole] = useState('')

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

  const addAttendee = () => {
    if (newName.trim()) {
      setAttendees([...attendees, { name: newName.trim(), role: newRole.trim() }])
      setNewName('')
      setNewRole('')
    }
  }

  const handleStart = () => {
    const domainTerms = extraTerms.split(',').map(t => t.trim()).filter(Boolean)
    const keyterms = [
      ...attendees.map(a => a.name),
      ...domainTerms,
      ...(topic ? [topic] : [])
    ]
    onStart({ attendees, keyterms, domainTerms, domainContext: topic || 'General Business' })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Quick setup for best accuracy</DialogTitle>
          <p className="text-sm leading-6 text-muted-foreground">Add attendees and context so transcript repair and AI outputs stay grounded.</p>
        </DialogHeader>

        <div className="max-h-[min(68vh,520px)] space-y-4 overflow-y-auto py-2 pr-1">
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
