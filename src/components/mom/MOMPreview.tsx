import { CalendarClock, CheckCircle2, ChevronDown, ClipboardCheck, Clipboard, FileText, ListChecks, Loader2, Mail, Pencil, RotateCcw, Sheet, ShieldAlert, Sparkles } from 'lucide-react'
import { useState, type ComponentType } from 'react'
import { Button } from '@/components/ui/button'
import { PremiumSelect } from '../ui/premium-select'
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
  const importClarificationQuestions = useMOMStore(s => s.importClarificationQuestions)
  const transcriptText = useMOMStore(s => s.transcriptText)
  const sheetsEnabled = useSettingsStore(s => s.sheetsIntegration.enabled)
  const notes = useTranscriptStore(s => s.notes)
  const [pushingSheets, setPushingSheets] = useState(false)
  const [notice, setNotice] = useState('')
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({})

  const toggleSection = (section: string) => {
    setCollapsedSections(prev => ({ ...prev, [section]: !prev[section] }))
  }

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

  const startNew = () => { resetMOM(); onStartNewMOM() }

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
    const bodyText = `Hi team,\n\nPlease find the Minutes of Meeting for "${meta.title || 'Untitled'}" below.\n\nExecutive Summary:\n${generatedMOM.executive_summary || 'N/A'}\n\nAction Items:\n${generatedMOM.action_items.map(a => `- ${a.task} (Owner: ${a.owner || 'Unassigned'}, Due: ${a.due_date || 'N/A'})`).join('\n')}\n\nView the full document:\n${supabaseUrl}/rest/v1/mom_ai_meetings?title=eq.${encodeURIComponent(meta.title || 'Untitled')}\n\nBest regards,\nMeeting 360`
    window.open(`https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${encodeURIComponent(bodyText)}`, '_blank')
  }

  const actionGroups = groupActionItems(generatedMOM.action_items)
  const m = generatedMOM.metadata

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-sm font-semibold text-foreground/90">MOM Preview + Export</h2>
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
            Copy
          </Button>
          <Button variant="outline" onClick={handleEmailMOM} className="border-blue-500/30 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/30">
            <Mail className="h-4 w-4" />
            Email
          </Button>
          {sheetsEnabled && (
            <Button
              variant="outline"
              onClick={runSheetsPush}
              disabled={pushingSheets || !transcriptText.trim()}
              title={!transcriptText.trim() ? 'No transcript available' : 'Push to Google Sheets'}
            >
              {pushingSheets ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sheet className="h-4 w-4" />}
              Sheets
            </Button>
          )}

          <Button variant="ghost" onClick={startNew}>
            <RotateCcw className="h-4 w-4" />
            New MOM
          </Button>
        </div>
      </div>

      {notice && (
        <div className="shrink-0 border-b border-border bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          {notice}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto bg-background p-3">
        <div className="mx-auto max-w-4xl rounded-lg border border-border bg-card p-4 shadow-sm">

          {/* Meeting details table — skip empty fields */}
          <table className="w-full border-collapse text-sm">
            <tbody>
              {m.title && <DetailRow label="Meeting Title" value={m.title} onChange={v => setMeta({ title: v })} />}
              {m.meeting_type && <DetailRow label="Type" value={m.meeting_type} onChange={v => setMeta({ meeting_type: v })} />}
              {m.date && <DetailRow label="Date" value={m.date} onChange={v => setMeta({ date: v })} />}
              {m.date_time && <DetailRow label="Time" value={m.date_time} onChange={v => setMeta({ date_time: v })} />}
              {m.mode && <DetailRow label="Mode" value={m.mode} onChange={v => setMeta({ mode: v })} />}
              {m.meeting_recording && <DetailRow label="Recording" value={m.meeting_recording} onChange={v => setMeta({ meeting_recording: v })} />}
              {m.facilitator && <DetailRow label="Facilitator" value={m.facilitator} onChange={v => setMeta({ facilitator: v })} />}
              {m.duration && <DetailRow label="Duration" value={m.duration} onChange={v => setMeta({ duration: v })} />}
              {m.attendees.length > 0 && (
                <DetailRow label="Attendees" value={formatAttendees(m.attendees)} onChange={v => setMeta({ attendees: parseAttendees(v) })} />
              )}
              {generatedMOM.agenda_items.length > 0 && (
                <DetailRow label="Agenda" value={generatedMOM.agenda_items.join(', ')} onChange={v => setMom({ agenda_items: splitList(v) })} />
              )}
            </tbody>
          </table>

          {/* Executive Summary */}
          {generatedMOM.executive_summary && (
            <>
              <SectionTitle
                title="Executive Summary"
                icon={Sparkles}
                collapsible
                collapsed={collapsedSections['exec']}
                onToggle={() => toggleSection('exec')}
              />
              {!collapsedSections['exec'] && (
                <div className="rounded-lg border border-border p-3">
                  <EditableArea
                    className="text-sm leading-6"
                    value={generatedMOM.executive_summary}
                    onChange={value => setMom({ executive_summary: value })}
                  />
                </div>
              )}
            </>
          )}

          {/* Key Discussions */}
          {generatedMOM.key_discussions.length > 0 && (
            <>
              <SectionTitle
                title="Key Discussions"
                icon={ListChecks}
                collapsible
                collapsed={collapsedSections['discussions']}
                onToggle={() => toggleSection('discussions')}
              />
              {!collapsedSections['discussions'] && (
                <div className="space-y-3">
                  {generatedMOM.key_discussions.map((d, index) => (
                    <div key={`discussion-${index}`} className="rounded-xl border border-border bg-card p-3">
                      <EditableText
                        className="text-sm font-semibold"
                        value={d.topic}
                        onChange={value => updateDiscussion(generatedMOM, updateGeneratedMOM, index, { topic: value })}
                      />
                      <EditableArea
                        className="mt-1.5 pl-3 text-sm leading-6 text-foreground/80"
                        value={d.summary}
                        onChange={value => updateDiscussion(generatedMOM, updateGeneratedMOM, index, { summary: value })}
                      />
                      {d.outcome && (
                        <EditableArea
                          className="mt-1.5 pl-3 text-xs italic text-muted-foreground"
                          value={`Outcome: ${d.outcome}`}
                          onChange={value => updateDiscussion(generatedMOM, updateGeneratedMOM, index, { outcome: value.replace(/^Outcome:\s*/i, '') })}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Decisions — authoritative cards */}
          {generatedMOM.decisions.length > 0 && (
            <>
              <SectionTitle
                title="Decisions"
                icon={CheckCircle2}
                collapsible
                collapsed={collapsedSections['decisions']}
                onToggle={() => toggleSection('decisions')}
              />
              {!collapsedSections['decisions'] && (
                <div className="space-y-2">
                  {generatedMOM.decisions.map((d, index) => (
                    <div key={`decision-${index}`} className="rounded-xl border border-emerald-500/20 bg-emerald-50/40 p-3 dark:bg-emerald-950/20">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <EditableArea
                            className="text-sm font-medium leading-5"
                            value={d.decision}
                            onChange={value => updateDecision(generatedMOM, updateGeneratedMOM, index, { decision: value })}
                          />
                          {d.decided_by && (
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="text-[11px] text-muted-foreground">Decided by:</span>
                              <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                                <EditableText
                                  value={d.decided_by}
                                  onChange={value => updateDecision(generatedMOM, updateGeneratedMOM, index, { decided_by: value })}
                                  className="text-[11px] font-semibold"
                                />
                              </span>
                            </div>
                          )}
                          {d.rationale && (
                            <EditableArea
                              className="text-xs leading-5 text-muted-foreground"
                              value={d.rationale}
                              onChange={value => updateDecision(generatedMOM, updateGeneratedMOM, index, { rationale: value })}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Action Items — card chips */}
          {Object.entries(actionGroups).map(([group, indexed]) => (
            <ActionSection
              key={group}
              title={`Action Items – ${group}`}
              items={indexed}
              mom={generatedMOM}
              update={updateGeneratedMOM}
              collapsed={collapsedSections[group]}
              onToggle={() => toggleSection(group)}
            />
          ))}

          {/* Risks & Concerns */}
          {generatedMOM.risks_and_concerns.length > 0 && (
            <>
              <SectionTitle
                title="Risks & Concerns"
                icon={ShieldAlert}
                collapsible
                collapsed={collapsedSections['risks']}
                onToggle={() => toggleSection('risks')}
              />
              {!collapsedSections['risks'] && (
                <div className="space-y-2 text-sm">
                  {generatedMOM.risks_and_concerns.map((r, index) => (
                    <div key={`risk-${index}`} className="rounded-xl border border-border p-3">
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
                          className="mt-1 text-xs italic text-muted-foreground"
                          value={`Impact: ${r.impact}`}
                          onChange={value => updateRisk(generatedMOM, updateGeneratedMOM, index, { impact: value.replace(/^Impact:\s*/i, '') })}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Next Steps */}
          {generatedMOM.next_steps && (
            <>
              <SectionTitle
                title="Next Steps"
                icon={CalendarClock}
                collapsible
                collapsed={collapsedSections['nextSteps']}
                onToggle={() => toggleSection('nextSteps')}
              />
              {!collapsedSections['nextSteps'] && (
                <div className="rounded-lg border border-border p-3">
                  <EditableArea
                    className="text-sm leading-6"
                    value={generatedMOM.next_steps}
                    onChange={value => setMom({ next_steps: value })}
                  />
                </div>
              )}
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
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      AI needs clarification on {generatedMOM.clarification_questions.length} point{generatedMOM.clarification_questions.length !== 1 ? 's' : ''}:
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => importClarificationQuestions(generatedMOM.clarification_questions.map(q => q.question))}
                      className="h-7 text-xs border-amber-500/40 text-amber-700 hover:bg-amber-100 bg-amber-50/50"
                    >
                      Answer Clarification Questions
                    </Button>
                  </div>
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
                  <p className="text-xs font-semibold text-amber-600 dark:text-amber-500">Low confidence items — verify before distributing:</p>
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
            Generated by Meeting 360 | Page 1 of 1
          </div>
        </div>
      </div>

    </section>
  )
}

// ── UI primitives ────────────────────────────────────────────────────────────

function DetailRow({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <tr className="group">
      <td className="w-40 border border-border bg-muted/30 px-3 py-2 text-xs font-medium text-muted-foreground">{label}</td>
      <td className="border border-border px-3 py-2">
        <div className="flex items-center gap-1.5">
          <EditableText value={value} onChange={onChange} className="flex-1 text-sm" />
          <Pencil className="h-3 w-3 shrink-0 text-muted-foreground/30 opacity-0 transition-opacity group-hover:opacity-100" />
        </div>
      </td>
    </tr>
  )
}

function SectionTitle({
  title,
  icon: Icon,
  collapsible,
  collapsed,
  onToggle
}: {
  title: string
  icon?: ComponentType<{ className?: string }>
  collapsible?: boolean
  collapsed?: boolean
  onToggle?: () => void
}) {
  return (
    <div
      onClick={collapsible ? onToggle : undefined}
      className={`mt-6 flex items-center justify-between gap-2 rounded-xl bg-primary/8 border border-primary/15 px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-primary select-none transition-all ${collapsible ? 'cursor-pointer hover:bg-primary/12' : ''}`}
    >
      <div className="flex items-center gap-2">
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0 opacity-90" />}
        <span>{title}</span>
      </div>
      {collapsible && onToggle && (
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-200 ${collapsed ? '-rotate-90 text-primary/50' : 'text-primary'}`} />
      )}
    </div>
  )
}

function EditableText({ value, onChange, className = '' }: { value: string; onChange: (value: string) => void; className?: string }) {
  return <input className={`bg-transparent outline-none focus:bg-muted ${className}`} value={value} onChange={event => onChange(event.target.value)} />
}

function EditableArea({ value, onChange, className = '' }: { value: string; onChange: (value: string) => void; className?: string }) {
  return <textarea className={`min-h-10 w-full resize-y bg-transparent outline-none focus:bg-muted ${className}`} value={value} onChange={event => onChange(event.target.value)} />
}

function ActionSection({
  title, items, mom, update, collapsed, onToggle,
}: {
  title: string
  items: { item: MOMActionItem; index: number }[]
  mom: GeneratedMOM
  update: (mom: GeneratedMOM) => void
  collapsed?: boolean
  onToggle?: () => void
}) {
  if (!items.length) return null
  return (
    <>
      <SectionTitle title={title} icon={ClipboardCheck} collapsible collapsed={collapsed} onToggle={onToggle} />
      {!collapsed && (
        <div className="grid gap-2 sm:grid-cols-2">
          {items.map(({ item, index }) => (
            <div key={index} className="space-y-2 rounded-xl border border-border bg-card p-3">
              {/* Serial + task + priority */}
              <div className="flex items-start gap-2">
                <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${priorityBg(item.priority)}`}>
                  {item.serial}
                </span>
                <EditableText
                  className="min-w-0 flex-1 text-sm font-semibold leading-5"
                  value={item.task}
                  onChange={value => updateActionAt(mom, update, index, { task: value })}
                />
                <PremiumSelect
                  size="pill"
                  className={`ml-1 shrink-0 ${priorityPillClass(item.priority)}`}
                  value={item.priority}
                  onChange={event => updateActionAt(mom, update, index, { priority: event.target.value as MOMActionItem['priority'] })}
                  title="Change priority"
                >
                  <option>High</option>
                  <option>Medium</option>
                  <option>Low</option>
                </PremiumSelect>
              </div>
              {/* Owner + due date chips */}
              <div className="flex flex-wrap gap-1.5 pl-7">
                <div className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5">
                  <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary text-[8px] font-bold text-primary-foreground">
                    {(item.owner || '?')[0].toUpperCase()}
                  </span>
                  <EditableText
                    value={item.owner}
                    onChange={value => updateActionAt(mom, update, index, { owner: value })}
                    className="w-auto max-w-[120px] min-w-[40px] text-[11px] font-medium text-primary"
                  />
                </div>
                {item.due_date && (
                  <div className="flex items-center gap-1 rounded-full border border-border/50 bg-muted/60 px-2 py-0.5">
                    <CalendarClock className="h-2.5 w-2.5 shrink-0 text-muted-foreground" />
                    <EditableText
                      value={item.due_date}
                      onChange={value => updateActionAt(mom, update, index, { due_date: value })}
                      className="w-auto max-w-[120px] min-w-[50px] text-[11px] text-muted-foreground"
                    />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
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
  if (priority === 'Low') return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
  return 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
}

function priorityBg(priority: MOMActionItem['priority']) {
  if (priority === 'High') return 'bg-red-500'
  if (priority === 'Low') return 'bg-emerald-500'
  return 'bg-amber-500'
}
