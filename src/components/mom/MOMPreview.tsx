import { CalendarClock, CheckCircle2, ClipboardCheck, Clipboard, FileText, ListChecks, Loader2, RotateCcw, Sheet, ShieldAlert, Sparkles, Mail } from 'lucide-react'
import { useState, type ComponentType } from 'react'
import { Button } from '@/components/ui/button'
import { useMOMStore } from '../../store/momStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useTranscriptStore } from '../../store/transcriptStore'
import { copyMOMToClipboard, exportMOMToDOCX, exportMOMToPDF } from '../../utils/momExport'
import { formatAttendees, type GeneratedMOM, type MOMActionItem, type MOMMetadata } from '../../utils/momFormatter'
import { pushMeetingToSheets } from '../../utils/integrations/sheetsDispatch'

interface Props {
  onStartNewMOM: () => void
}

export function MOMPreview({ onStartNewMOM }: Props) {
  const generatedMOM = useMOMStore(s => s.generatedMOM)
  const updateGeneratedMOM = useMOMStore(s => s.updateGeneratedMOM)
  const resetMOM = useMOMStore(s => s.resetMOM)
  const transcriptText = useMOMStore(s => s.transcriptText)
  const sheetsEnabled = useSettingsStore(s => s.sheetsIntegration.enabled)
  const notes = useTranscriptStore(s => s.notes)
  const [pushingSheets, setPushingSheets] = useState(false)
  const [notice, setNotice] = useState('')

  if (!generatedMOM) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
        MOM preview will appear after gap questions are completed.
      </div>
    )
  }

  if (!generatedMOM.metadata) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center">
        <p className="text-sm font-semibold text-destructive">MOM format outdated.</p>
        <p className="mt-1 text-sm text-muted-foreground">This MOM was generated with a previous version. Please generate a new MOM.</p>
      </div>
    )
  }

  const setMeta = (patch: Partial<MOMMetadata>) =>
    updateGeneratedMOM({ ...generatedMOM, metadata: { ...generatedMOM.metadata, ...patch } })

  const setMom = (patch: Partial<Omit<GeneratedMOM, 'metadata'>>) =>
    updateGeneratedMOM({ ...generatedMOM, ...patch })

  const startNew = () => {
    resetMOM()
    onStartNewMOM()
  }
  const notify = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(''), 3500)
  }
  const runExport = async (type: 'pdf' | 'docx') => {
    if (!generatedMOM.executive_summary && generatedMOM.action_items.length === 0 && generatedMOM.key_discussions.length === 0) {
      notify('MOM is empty. Add some content before exporting.')
      return
    }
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

  const runSheetsPush = async () => {
    if (pushingSheets) return
    setPushingSheets(true)
    try {
      const meta = generatedMOM.metadata
      await pushMeetingToSheets({
        meetingId: `mom-${Date.now()}`,
        meetingTitle: meta.title || 'Untitled MOM',
        transcriptText,
        startedAt: null,
        endedAt: Date.now(),
        mom: generatedMOM,
        notes,
      })
    } finally {
      setPushingSheets(false)
    }
  }

  const handleEmailMOM = () => {
    const meta = generatedMOM.metadata
    const subject = encodeURIComponent(`Minutes of Meeting: ${meta.title || 'Untitled'}`)
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://your-supabase-project.supabase.co'
    
    const bodyText = `Hi team,

Please find the Minutes of Meeting for "${meta.title || 'Untitled'}" below.

Executive Summary:
${generatedMOM.executive_summary || 'N/A'}

Action Items:
${generatedMOM.action_items.map(a => `- ${a.task} (Owner: ${a.owner || 'Unassigned'}, Due: ${a.due_date || 'N/A'})`).join('\n')}

View the full document securely on our Cloud Database:
${supabaseUrl}/rest/v1/mom_ai_meetings?title=eq.${encodeURIComponent(meta.title || 'Untitled')}

Best regards,
FI MOM AI`

    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${encodeURIComponent(bodyText)}`
    window.open(gmailUrl, '_blank')
  }

  const actionGroups = groupActionItems(generatedMOM.action_items)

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
          <Button variant="outline" onClick={handleEmailMOM} className="border-blue-500/30 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/30">
            <Mail className="h-4 w-4 mr-1.5" />
            Email MOM
          </Button>
          {sheetsEnabled && (
            <Button
              variant="outline"
              onClick={runSheetsPush}
              disabled={pushingSheets || !transcriptText.trim()}
              title={!transcriptText.trim() ? 'No transcript available' : 'Push to Google Sheets'}
            >
              {pushingSheets ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sheet className="h-4 w-4" />}
              Push to Sheets
            </Button>
          )}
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
          <EditableTitle
            value={generatedMOM.metadata.title}
            onChange={value => setMeta({ title: value })}
          />

          {/* Meeting Details */}
          <table className="mt-5 w-full border-collapse text-sm">
            <tbody>
              <DetailRow label="Meeting Title" value={generatedMOM.metadata.title} onChange={value => setMeta({ title: value })} />
              <DetailRow label="Meeting Type" value={generatedMOM.metadata.meeting_type} onChange={value => setMeta({ meeting_type: value })} />
              <DetailRow label="Date" value={generatedMOM.metadata.date} onChange={value => setMeta({ date: value })} />
              <DetailRow label="Time" value={generatedMOM.metadata.date_time} onChange={value => setMeta({ date_time: value })} />
              <DetailRow label="Mode" value={generatedMOM.metadata.mode} onChange={value => setMeta({ mode: value })} />
              <DetailRow label="Recording" value={generatedMOM.metadata.meeting_recording} onChange={value => setMeta({ meeting_recording: value })} />
              {generatedMOM.metadata.facilitator && (
                <DetailRow label="Facilitator" value={generatedMOM.metadata.facilitator} onChange={value => setMeta({ facilitator: value })} />
              )}
              {generatedMOM.metadata.duration && (
                <DetailRow label="Duration" value={generatedMOM.metadata.duration} onChange={value => setMeta({ duration: value })} />
              )}
              <DetailRow
                label="Attendees"
                value={formatAttendees(generatedMOM.metadata.attendees)}
                onChange={value => setMeta({ attendees: parseAttendees(value) })}
              />
              <DetailRow
                label="Agenda"
                value={generatedMOM.agenda_items.join(', ')}
                onChange={value => setMom({ agenda_items: splitList(value) })}
              />
            </tbody>
          </table>

          {/* Executive Summary */}
          {generatedMOM.executive_summary && (
            <>
              <SectionTitle title="Executive Summary" icon={Sparkles} />
              <div className="rounded-lg border border-border p-3">
                <EditableArea
                  className="text-sm leading-6"
                  value={generatedMOM.executive_summary}
                  onChange={value => setMom({ executive_summary: value })}
                />
              </div>
            </>
          )}

          {/* Key Discussions */}
          {generatedMOM.key_discussions.length > 0 && (
            <>
              <SectionTitle title="Key Discussions" icon={ListChecks} />
              <div className="space-y-4">
                {generatedMOM.key_discussions.map((d, index) => (
                  <div key={`discussion-${index}`} className="rounded-lg border border-border p-3">
                    <EditableText
                      className="font-semibold"
                      value={d.topic}
                      onChange={value => updateDiscussion(generatedMOM, updateGeneratedMOM, index, { topic: value })}
                    />
                    <EditableArea
                      className="mt-2 pl-4 text-sm leading-6"
                      value={d.summary}
                      onChange={value => updateDiscussion(generatedMOM, updateGeneratedMOM, index, { summary: value })}
                    />
                    {d.outcome && (
                      <EditableArea
                        className="mt-2 pl-4 text-sm italic text-muted-foreground"
                        value={`Outcome: ${d.outcome}`}
                        onChange={value => updateDiscussion(generatedMOM, updateGeneratedMOM, index, { outcome: value.replace(/^Outcome:\s*/i, '') })}
                      />
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Decisions */}
          {generatedMOM.decisions.length > 0 && (
            <>
              <SectionTitle title="Decisions" icon={CheckCircle2} />
              <ul className="space-y-3 text-sm">
                {generatedMOM.decisions.map((d, index) => (
                  <li key={`decision-${index}`} className="rounded-lg border border-border p-3">
                    <EditableArea
                      value={`${d.decision} (By: ${d.decided_by})`}
                      onChange={value => {
                        const byMatch = value.match(/\(By:\s*([^)]+)\)/i)
                        updateDecision(generatedMOM, updateGeneratedMOM, index, {
                          decision: value.replace(/\s*\(By:\s*[^)]+\)\s*/i, '').trim(),
                          decided_by: byMatch?.[1]?.trim() || d.decided_by,
                        })
                      }}
                    />
                    <EditableArea
                      className="mt-1 text-xs text-muted-foreground"
                      value={d.rationale}
                      onChange={value => updateDecision(generatedMOM, updateGeneratedMOM, index, { rationale: value })}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}

          {/* Action Items — grouped */}
          {Object.entries(actionGroups).map(([group, indexed]) => (
            <ActionSection
              key={group}
              title={`Action Items – ${group}`}
              items={indexed}
              mom={generatedMOM}
              update={updateGeneratedMOM}
            />
          ))}

          {/* Risks & Concerns */}
          {generatedMOM.risks_and_concerns.length > 0 && (
            <>
              <SectionTitle title="Risks & Concerns" icon={ShieldAlert} />
              <div className="space-y-3 text-sm">
                {generatedMOM.risks_and_concerns.map((r, index) => (
                  <div key={`risk-${index}`} className="rounded-lg border border-border p-3">
                    <EditableArea
                      className="font-medium"
                      value={r.risk}
                      onChange={value => updateRisk(generatedMOM, updateGeneratedMOM, index, { risk: value })}
                    />
                    {r.raised_by && (
                      <EditableText
                        className="mt-1 text-xs text-muted-foreground"
                        value={`Raised by: ${r.raised_by}`}
                        onChange={value => updateRisk(generatedMOM, updateGeneratedMOM, index, { raised_by: value.replace(/^Raised by:\s*/i, '') })}
                      />
                    )}
                    {r.impact && (
                      <EditableArea
                        className="mt-1 text-xs text-muted-foreground italic"
                        value={`Impact: ${r.impact}`}
                        onChange={value => updateRisk(generatedMOM, updateGeneratedMOM, index, { impact: value.replace(/^Impact:\s*/i, '') })}
                      />
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Next Steps */}
          {generatedMOM.next_steps && (
            <>
              <SectionTitle title="Next Steps" icon={CalendarClock} />
              <div className="rounded-lg border border-border p-3">
                <EditableArea
                  className="text-sm leading-6"
                  value={generatedMOM.next_steps}
                  onChange={value => setMom({ next_steps: value })}
                />
              </div>
            </>
          )}

          {/* Next Meeting */}
          <div className="mt-6 border-t border-border pt-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Next Meeting: </span>
            <EditableText
              className="inline-block"
              value={generatedMOM.next_meeting || 'Not decided'}
              onChange={value => setMom({ next_meeting: value || null })}
            />
          </div>

          {(generatedMOM.clarification_questions.length > 0 || generatedMOM.low_confidence_items.length > 0) && (
            <div className="mt-5 rounded-lg border border-amber-400/40 bg-amber-50 p-4 dark:bg-amber-950/30">
              {generatedMOM.clarification_questions.length > 0 && (
                <>
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                    AI needs clarification on {generatedMOM.clarification_questions.length} point{generatedMOM.clarification_questions.length !== 1 ? 's' : ''} — navigate to "Add Context" to answer these:
                  </p>
                  <ul className="mt-2 space-y-1">
                    {generatedMOM.clarification_questions.map((q, i) => (
                      <li key={i} className="text-xs text-amber-700 dark:text-amber-300">
                        • {q.question}{q.context ? <span className="ml-1 opacity-60">({q.context})</span> : null}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {generatedMOM.low_confidence_items.length > 0 && (
                <div className={generatedMOM.clarification_questions.length > 0 ? 'mt-3' : ''}>
                  <p className="text-xs font-semibold text-amber-600 dark:text-amber-500">
                    Low confidence items — verify before distributing:
                  </p>
                  <ul className="mt-1 space-y-1">
                    {generatedMOM.low_confidence_items.map((item, i) => (
                      <li key={i} className="text-xs text-amber-700 dark:text-amber-300">
                        • <span className="font-medium">{item.topic}</span>{item.note ? `: ${item.note}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="mt-3 text-center text-xs text-muted-foreground">
            Generated by FI MOM | Page 1 of 1
          </div>
        </div>
      </div>
    </section>
  )
}

// ── UI primitives ────────────────────────────────────────────────────────────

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

function SectionTitle({ title, icon: Icon }: { title: string; icon?: ComponentType<{ className?: string }> }) {
  return (
    <h3 className="mt-6 flex items-center gap-2 bg-slate-700 px-3 py-2 text-sm font-bold text-white">
      {Icon && <Icon className="h-4 w-4 shrink-0" />}
      <span>{title}</span>
    </h3>
  )
}

function EditableText({ value, onChange, className = '' }: { value: string; onChange: (value: string) => void; className?: string }) {
  return <input className={`w-full bg-transparent outline-none focus:bg-muted ${className}`} value={value} onChange={event => onChange(event.target.value)} />
}

function EditableArea({ value, onChange, className = '' }: { value: string; onChange: (value: string) => void; className?: string }) {
  return <textarea className={`min-h-10 w-full resize-y bg-transparent outline-none focus:bg-muted ${className}`} value={value} onChange={event => onChange(event.target.value)} />
}

function ActionSection({
  title,
  items,
  mom,
  update,
}: {
  title: string
  items: { item: MOMActionItem; index: number }[]
  mom: GeneratedMOM
  update: (mom: GeneratedMOM) => void
}) {
  if (!items.length) return null
  return (
    <>
      <SectionTitle title={title} icon={ClipboardCheck} />
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-muted">
            <th className="w-12 border border-border px-2 py-2 text-left">No.</th>
            <th className="border border-border px-2 py-2 text-left">Task</th>
            <th className="w-36 border border-border px-2 py-2 text-left">Owner</th>
            <th className="w-24 border border-border px-2 py-2 text-left">Priority</th>
            <th className="w-32 border border-border px-2 py-2 text-left">Due Date</th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ item, index }) => (
            <tr key={index}>
              <td className="border border-border px-2 py-2 text-center">
                <EditableText
                  value={String(item.serial)}
                  onChange={value => updateActionAt(mom, update, index, { serial: Number(value) || item.serial })}
                />
              </td>
              <td className="border border-border px-2 py-2">
                <EditableText
                  value={item.task}
                  onChange={value => updateActionAt(mom, update, index, { task: value })}
                />
              </td>
              <td className="border border-border px-2 py-2">
                <EditableText
                  value={item.owner}
                  onChange={value => updateActionAt(mom, update, index, { owner: value })}
                />
              </td>
              <td className="border border-border px-2 py-2">
                <select
                  className={`w-full appearance-none rounded-full border px-2.5 py-1 text-xs font-semibold outline-none transition-colors cursor-pointer ${priorityPillClass(item.priority)}`}
                  value={item.priority}
                  onChange={event => updateActionAt(mom, update, index, { priority: event.target.value as MOMActionItem['priority'] })}
                  title="Change priority"
                >
                  <option>High</option>
                  <option>Medium</option>
                  <option>Low</option>
                </select>
              </td>
              <td className="border border-border px-2 py-2">
                <EditableText
                  value={item.due_date}
                  onChange={value => updateActionAt(mom, update, index, { due_date: value })}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

// ── Update helpers ───────────────────────────────────────────────────────────

function groupActionItems(items: MOMActionItem[]) {
  const groups: Record<string, { item: MOMActionItem; index: number }[]> = {}
  items.forEach((item, index) => {
    const key = item.group || 'General'
    if (!groups[key]) groups[key] = []
    groups[key].push({ item, index })
  })
  return groups
}

function updateDiscussion(
  mom: GeneratedMOM,
  update: (mom: GeneratedMOM) => void,
  index: number,
  patch: Partial<GeneratedMOM['key_discussions'][number]>,
) {
  update({ ...mom, key_discussions: mom.key_discussions.map((d, i) => i === index ? { ...d, ...patch } : d) })
}

function updateDecision(
  mom: GeneratedMOM,
  update: (mom: GeneratedMOM) => void,
  index: number,
  patch: Partial<GeneratedMOM['decisions'][number]>,
) {
  update({ ...mom, decisions: mom.decisions.map((d, i) => i === index ? { ...d, ...patch } : d) })
}

function updateActionAt(
  mom: GeneratedMOM,
  update: (mom: GeneratedMOM) => void,
  index: number,
  patch: Partial<MOMActionItem>,
) {
  update({ ...mom, action_items: mom.action_items.map((item, i) => i === index ? { ...item, ...patch } : item) })
}

function updateRisk(
  mom: GeneratedMOM,
  update: (mom: GeneratedMOM) => void,
  index: number,
  patch: Partial<GeneratedMOM['risks_and_concerns'][number]>,
) {
  update({ ...mom, risks_and_concerns: mom.risks_and_concerns.map((r, i) => i === index ? { ...r, ...patch } : r) })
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

function priorityPillClass(priority: MOMActionItem['priority']) {
  if (priority === 'High') return 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300 hover:bg-red-500/20'
  if (priority === 'Low')  return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
  return 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
}
