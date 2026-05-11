import { Clipboard, FileText, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useMOMStore } from '../../store/momStore'
import { copyMOMToClipboard, exportMOMToDOCX, exportMOMToPDF } from '../../utils/momExport'
import { formatAttendees, type GeneratedMOM, type MOMActionItem } from '../../utils/momFormatter'

interface Props {
  onStartNewMOM: () => void
}

export function MOMPreview({ onStartNewMOM }: Props) {
  const generatedMOM = useMOMStore(s => s.generatedMOM)
  const updateGeneratedMOM = useMOMStore(s => s.updateGeneratedMOM)
  const resetMOM = useMOMStore(s => s.resetMOM)
  const [notice, setNotice] = useState('')

  if (!generatedMOM) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
        MOM preview will appear after gap questions are completed.
      </div>
    )
  }

  const setMom = (patch: Partial<GeneratedMOM>) => updateGeneratedMOM({ ...generatedMOM, ...patch })
  const startNew = () => {
    resetMOM()
    onStartNewMOM()
  }
  const notify = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3500)
  }
  const runExport = async (type: 'pdf' | 'docx') => {
    try {
      const path = type === 'pdf' ? await exportMOMToPDF(generatedMOM) : await exportMOMToDOCX(generatedMOM)
      notify(`MOM ${type.toUpperCase()} saved${path ? `: ${path}` : '.'}`)
    } catch (err) {
      if (err !== 'Save cancelled') notify(`Failed to save MOM ${type.toUpperCase()}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  const copyText = async () => {
    try {
      await copyMOMToClipboard(generatedMOM)
      notify('MOM copied to clipboard.')
    } catch (err) {
      notify(`Failed to copy MOM: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 className="font-semibold">MOM Preview + Export</h2>
          <p className="text-xs text-muted-foreground">Click any field to edit before export.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => runExport('pdf')}>
            <FileText className="h-4 w-4" />
            Export PDF
          </Button>
          <Button variant="outline" onClick={() => runExport('docx')}>
            Export DOCX
          </Button>
          <Button variant="ghost" onClick={copyText}>
            <Clipboard className="h-4 w-4" />
            Copy to Clipboard
          </Button>
          <Button variant="ghost" onClick={startNew}>
            <RotateCcw className="h-4 w-4" />
            Start New MOM
          </Button>
        </div>
      </div>
      {notice && (
        <div className="shrink-0 border-b border-border bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          {notice}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto bg-background p-5">
        <div className="mx-auto max-w-4xl rounded-lg border border-border bg-card p-6 shadow-sm">
          <EditableTitle value={generatedMOM.meetingTitle} onChange={value => setMom({ meetingTitle: value })} />

          <table className="mt-5 w-full border-collapse text-sm">
            <tbody>
              <DetailRow label="Meeting Title" value={generatedMOM.meetingTitle} onChange={value => setMom({ meetingTitle: value })} />
              <DetailRow label="Date" value={generatedMOM.meetingDate} onChange={value => setMom({ meetingDate: value })} />
              <DetailRow label="Mode" value={generatedMOM.mode} onChange={value => setMom({ mode: value })} />
              <DetailRow label="Attendees" value={formatAttendees(generatedMOM.attendees)} onChange={value => setMom({ attendees: parseAttendees(value) })} />
              <DetailRow label="Agenda" value={generatedMOM.agenda.join(', ')} onChange={value => setMom({ agenda: splitList(value) })} />
            </tbody>
          </table>

          <SectionTitle title="Points Discussed" />
          <div className="space-y-4">
            {generatedMOM.pointsDiscussed.map((point, index) => (
              <div key={`point-${index}`} className="rounded-lg border border-border p-3">
                <EditableText className="font-semibold" value={point.topic} onChange={value => updatePoint(generatedMOM, updateGeneratedMOM, index, { topic: value })} />
                <EditableArea className="mt-2 pl-4 text-sm leading-6" value={point.discussion} onChange={value => updatePoint(generatedMOM, updateGeneratedMOM, index, { discussion: value })} />
                {point.outcome && <EditableArea className="mt-2 pl-4 text-sm italic text-muted-foreground" value={`Outcome: ${point.outcome}`} onChange={value => updatePoint(generatedMOM, updateGeneratedMOM, index, { outcome: value.replace(/^Outcome:\s*/i, '') })} />}
              </div>
            ))}
          </div>

          {generatedMOM.decisions.length > 0 && (
            <>
              <SectionTitle title="Decisions" />
              <ul className="space-y-3 text-sm">
                {generatedMOM.decisions.map((decision, index) => (
                  <li key={`decision-${index}`} className="rounded-lg border border-border p-3">
                    <EditableArea value={`${decision.decision} (By: ${decision.owner})`} onChange={value => updateDecisionLine(generatedMOM, updateGeneratedMOM, index, value)} />
                    <EditableArea className="mt-1 text-xs text-muted-foreground" value={decision.reason} onChange={value => updateDecision(generatedMOM, updateGeneratedMOM, index, { reason: value })} />
                  </li>
                ))}
              </ul>
            </>
          )}

          <ActionSection title="Action Items for Vendor/Dev Team" items={generatedMOM.actionItemsVendor} onChange={items => setMom({ actionItemsVendor: items })} />
          <ActionSection title="Action Items for Client" items={generatedMOM.actionItemsClient} onChange={items => setMom({ actionItemsClient: items })} />

          <div className="mt-8 border-t border-border pt-3 text-center text-xs text-muted-foreground">
            Generated by FI MOM | Page 1 of 1
          </div>
        </div>
      </div>
    </section>
  )
}

function EditableTitle({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      className="w-full bg-transparent text-center text-lg font-bold outline-none focus:bg-muted"
      value={value}
      onChange={event => onChange(event.target.value)}
    />
  )
}

function DetailRow({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <tr>
      <td className="w-44 border border-border bg-muted px-3 py-2 font-semibold">{label}</td>
      <td className="border border-border px-3 py-2">
        <EditableText value={value} onChange={onChange} />
      </td>
    </tr>
  )
}

function SectionTitle({ title }: { title: string }) {
  return <h3 className="mt-6 bg-slate-700 px-3 py-2 text-sm font-bold text-white">{title}</h3>
}

function EditableText({ value, onChange, className = '' }: { value: string; onChange: (value: string) => void; className?: string }) {
  return <input className={`w-full bg-transparent outline-none focus:bg-muted ${className}`} value={value} onChange={event => onChange(event.target.value)} />
}

function EditableArea({ value, onChange, className = '' }: { value: string; onChange: (value: string) => void; className?: string }) {
  return <textarea className={`min-h-10 w-full resize-y bg-transparent outline-none focus:bg-muted ${className}`} value={value} onChange={event => onChange(event.target.value)} />
}

function ActionSection({ title, items, onChange }: { title: string; items: MOMActionItem[]; onChange: (items: MOMActionItem[]) => void }) {
  if (!items.length) return null
  return (
    <>
      <SectionTitle title={title} />
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-muted">
            <th className="border border-border px-2 py-2 text-left">Serial</th>
            <th className="border border-border px-2 py-2 text-left">Task Description</th>
            <th className="border border-border px-2 py-2 text-left">Owner</th>
            <th className="border border-border px-2 py-2 text-left">Priority</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${title}-${index}`}>
              <td className="w-16 border border-border px-2 py-2">
                <EditableText value={String(item.serial)} onChange={value => onChange(updateAction(items, index, { serial: Number(value) || index + 1 }))} />
              </td>
              <td className="border border-border px-2 py-2">
                <EditableText value={item.task} onChange={value => onChange(updateAction(items, index, { task: value }))} />
              </td>
              <td className="w-40 border border-border px-2 py-2">
                <EditableText value={item.owner} onChange={value => onChange(updateAction(items, index, { owner: value }))} />
              </td>
              <td className="w-28 border border-border px-2 py-2">
                <select className={`rounded-md bg-transparent px-2 py-1 font-medium outline-none ${priorityColor(item.priority)}`} value={item.priority} onChange={event => onChange(updateAction(items, index, { priority: event.target.value as MOMActionItem['priority'] }))}>
                  <option>High</option>
                  <option>Medium</option>
                  <option>Low</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function updatePoint(mom: GeneratedMOM, update: (mom: GeneratedMOM) => void, index: number, patch: Partial<GeneratedMOM['pointsDiscussed'][number]>) {
  update({ ...mom, pointsDiscussed: mom.pointsDiscussed.map((point, i) => i === index ? { ...point, ...patch } : point) })
}

function updateDecision(mom: GeneratedMOM, update: (mom: GeneratedMOM) => void, index: number, patch: Partial<GeneratedMOM['decisions'][number]>) {
  update({ ...mom, decisions: mom.decisions.map((decision, i) => i === index ? { ...decision, ...patch } : decision) })
}

function updateDecisionLine(mom: GeneratedMOM, update: (mom: GeneratedMOM) => void, index: number, value: string) {
  const ownerMatch = value.match(/\(By:\s*([^)]+)\)/i)
  updateDecision(mom, update, index, {
    decision: value.replace(/\s*\(By:\s*[^)]+\)\s*/i, '').trim(),
    owner: ownerMatch?.[1]?.trim() || mom.decisions[index].owner,
  })
}

function updateAction(items: MOMActionItem[], index: number, patch: Partial<MOMActionItem>) {
  return items.map((item, i) => i === index ? { ...item, ...patch } : item)
}

function parseAttendees(value: string) {
  return splitList(value).map(item => {
    const match = item.match(/^(.+?)\s*\((.+)\)$/)
    return { name: (match?.[1] ?? item).trim(), role: (match?.[2] ?? '').trim() }
  })
}

function splitList(value: string) {
  return value.split(',').map(item => item.trim()).filter(Boolean)
}

function priorityColor(priority: MOMActionItem['priority']) {
  if (priority === 'High') return 'text-red-600'
  if (priority === 'Low') return 'text-green-600'
  return 'text-amber-600'
}
