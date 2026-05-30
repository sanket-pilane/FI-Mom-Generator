import { CalendarClock, CheckCircle2, ChevronDown, ClipboardCheck, Clipboard, FileText, ListChecks, Loader2, Mail, Pencil, Sheet, ShieldAlert, Sparkles, Plus, Check, Users } from 'lucide-react'
import { useState, useEffect, useRef, type ComponentType } from 'react'
import { Button } from '@/components/ui/button'
import { PremiumSelect } from '../ui/premium-select'
import { useMOMStore } from '../../store/momStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useTranscriptStore } from '../../store/transcriptStore'
import { copyMOMToClipboard, exportMOMToDOCX, exportMOMToPDF } from '../../utils/momExport'
import { type GeneratedMOM, type MOMActionItem, type MOMMetadata, type MOMRequirement } from '../../utils/momFormatter'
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
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({
    'exec': false,
    'discussions': false,
    'decisions': false,
    'action-items': false,
    'requirements': false,
    'risks': false,
    'nextSteps': false
  })
  
  // PDF button export state machine
  const [exportState, setExportState] = useState<'idle' | 'shimmer' | 'spinning' | 'success'>('idle')
  
  // Editable states for executive summary
  const [isEditingExec, setIsEditingExec] = useState(false)
  const execTextareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (isEditingExec) {
      execTextareaRef.current?.focus()
    }
  }, [isEditingExec])

  if (!generatedMOM) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center text-sm text-muted-foreground shadow-sm">
        MOM preview will appear after gap questions are completed.
      </div>
    )
  }

  if (!generatedMOM.metadata) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center shadow-sm">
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

    if (type === 'pdf') {
      // Run shimmer -> spinner -> success sequence
      setExportState('shimmer')
      await new Promise(r => setTimeout(r, 600))
      setExportState('spinning')
      try {
        const path = await exportMOMToPDF(generatedMOM)
        setExportState('success')
        notify(`MOM PDF saved${path ? `: ${path}` : '.'}`)
        setTimeout(() => setExportState('idle'), 2500)
      } catch (err) {
        setExportState('idle')
        if (err !== 'Save cancelled') notify(`Failed to save MOM PDF: ${err instanceof Error ? err.message : String(err)}`)
      }
    } else {
      try {
        const path = await exportMOMToDOCX(generatedMOM)
        notify(`MOM DOCX saved${path ? `: ${path}` : '.'}`)
      } catch (err) {
        if (err !== 'Save cancelled') notify(`Failed to save MOM DOCX: ${err instanceof Error ? err.message : String(err)}`)
      }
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
      notify('MOM synced to Google Sheets.')
    } catch (err) {
      notify(`Sheets Sync failed: ${err instanceof Error ? err.message : String(err)}`)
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

  const toggleSection = (section: string) => {
    setCollapsedSections(prev => ({ ...prev, [section]: !prev[section] }))
  }

  // Action Items Enrichment helpers
  const addActionItem = () => {
    const newItems = [...generatedMOM.action_items, {
      serial: generatedMOM.action_items.length + 1,
      task: 'New Action Item details...',
      owner: 'Unassigned',
      group: 'General',
      priority: 'Medium' as const,
      due_date: 'TBD'
    }]
    setMom({ action_items: newItems })
    notify('Added new Action Item.')
  }

  const addDecisionItem = () => {
    const newDecisions = [...generatedMOM.decisions, {
      decision: 'New Decision details agreed upon...',
      decided_by: 'Team',
      rationale: 'Based on meeting consensus.'
    }]
    setMom({ decisions: newDecisions })
    notify('Added new Decision.')
  }

  const addRequirementItem = () => {
    const newReqs = [...(generatedMOM.requirements_captured || []), {
      id: crypto.randomUUID(),
      requirement: 'Newly gathered requirement details...',
      priority: 'Medium' as const
    }]
    setMom({ requirements_captured: newReqs })
    notify('Added new Requirement.')
  }

  const m = generatedMOM.metadata
  const wordCount = generatedMOM.executive_summary ? generatedMOM.executive_summary.split(/\s+/).filter(Boolean).length : 0

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-lg transition-colors duration-300 dark:border-white/10">
      
      {/* elevated sticky header */}
      <div className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-card/90 backdrop-blur-md px-6 py-4 shadow-sm dark:border-white/10">
        <div className="flex items-center gap-2">
          <div className="h-2 w-2 rounded-full bg-violet-500 animate-ping" />
          <h2 className="text-base font-bold text-foreground tracking-tight">MOM Preview + Export</h2>
        </div>
        
        <div className="flex flex-wrap gap-2.5">
          {/* Export PDF Button with Shimmer & State Transitions */}
          <button
            onClick={() => runExport('pdf')}
            disabled={exportState !== 'idle'}
            className={`relative overflow-hidden flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-all duration-300 ${
              exportState === 'success'
                ? 'bg-teal-500 hover:bg-teal-600 shadow-md'
                : 'bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 shadow-md hover:shadow-violet-500/20'
            }`}
          >
            {exportState === 'shimmer' && (
              <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent -translate-x-full animate-shimmer" />
            )}
            {exportState === 'spinning' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : exportState === 'success' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <FileText className="h-3.5 w-3.5 transition-transform group-hover:scale-110" />
            )}
            {exportState === 'spinning' ? 'Exporting...' : exportState === 'success' ? 'Saved!' : 'Export PDF'}
          </button>

          <Button variant="outline" size="sm" onClick={() => runExport('docx')} className="h-9 rounded-xl hover:bg-muted/80 dark:border-white/10">
            Export DOCX
          </Button>

          <Button variant="ghost" size="sm" onClick={copyText} className="h-9 rounded-xl hover:bg-muted/80 text-muted-foreground hover:text-foreground">
            <Clipboard className="h-3.5 w-3.5 text-muted-foreground mr-1" />
            Copy
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleEmailMOM}
            className="h-9 rounded-xl border-blue-500/30 text-blue-600 hover:bg-blue-50/50 dark:text-blue-400 dark:hover:bg-blue-950/30"
          >
            <Mail className="h-3.5 w-3.5 mr-1" />
            Email
          </Button>

          {sheetsEnabled && (
            <Button
              variant="outline"
              size="sm"
              onClick={runSheetsPush}
              className="h-9 rounded-xl border-emerald-500/30 text-emerald-600 hover:bg-emerald-50/50 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
              disabled={pushingSheets || !transcriptText.trim()}
              title={!transcriptText.trim() ? 'No transcript available' : 'Push to Google Sheets'}
            >
              {pushingSheets ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sheet className="h-3.5 w-3.5 mr-1" />}
              Sheets
            </Button>
          )}

          <button
            onClick={startNew}
            className="h-9 flex items-center gap-1.5 rounded-xl border border-dashed border-violet-500/40 px-3 text-xs font-semibold text-violet-600 hover:bg-violet-500/5 dark:text-violet-400 dark:border-violet-500/20"
          >
            <Plus className="h-3.5 w-3.5" />
            New MOM
          </button>
        </div>
      </div>

      {notice && (
        <div className="shrink-0 border-b border-emerald-500/20 bg-emerald-500/10 px-6 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 transition-all duration-300">
          {notice}
        </div>
      )}

      {/* Content Area with Custom Violet-Tint Scrollbar on Hover */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-background/50 p-6 scrollbar-custom">
        <div className="mx-auto max-w-4xl space-y-6 rounded-2xl border border-border bg-card p-6 shadow-soft dark:border-white/10 dark:bg-[#151728]">

          {/* Info Table as a Definition List */}
          <div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-sm dark:border-white/10 dark:bg-[#151728]/50">
            <dl className="divide-y divide-border/60 dark:divide-white/10">
              
              {m.title && (
                <div className="group flex flex-col sm:flex-row sm:items-center px-4 py-3 bg-muted/10 hover:bg-muted/25 transition-colors duration-200">
                  <dt className="flex items-center gap-1.5 w-full sm:w-44 text-[10px] font-bold uppercase tracking-wider text-muted-foreground select-none">
                    <FileText className="h-3 w-3 text-violet-500" />
                    Meeting Title
                  </dt>
                  <dd className="mt-1 sm:mt-0 flex-1 flex items-center gap-2">
                    <EditableText value={m.title} onChange={v => setMeta({ title: v })} className="w-full text-[13px] font-medium text-foreground outline-none focus:bg-muted/50 rounded px-1" />
                    <Pencil className="h-3 w-3 text-muted-foreground/40 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </dd>
                </div>
              )}

              {m.meeting_type && (
                <div className="group flex flex-col sm:flex-row sm:items-center px-4 py-3 hover:bg-muted/20 transition-colors duration-200">
                  <dt className="flex items-center gap-1.5 w-full sm:w-44 text-[10px] font-bold uppercase tracking-wider text-muted-foreground select-none">
                    <Sparkles className="h-3 w-3 text-violet-500" />
                    Type
                  </dt>
                  <dd className="mt-1 sm:mt-0 flex-1 flex items-center gap-2">
                    <EditableText value={m.meeting_type} onChange={v => setMeta({ meeting_type: v })} className="w-full text-[13px] text-foreground outline-none focus:bg-muted/50 rounded px-1" />
                    <Pencil className="h-3 w-3 text-muted-foreground/40 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </dd>
                </div>
              )}

              {m.date && (
                <div className="group flex flex-col sm:flex-row sm:items-center px-4 py-3 bg-muted/10 hover:bg-muted/25 transition-colors duration-200">
                  <dt className="flex items-center gap-1.5 w-full sm:w-44 text-[10px] font-bold uppercase tracking-wider text-muted-foreground select-none">
                    <CalendarClock className="h-3 w-3 text-violet-500" />
                    Date
                  </dt>
                  <dd className="mt-1 sm:mt-0 flex-1 flex items-center gap-2">
                    <EditableText value={m.date} onChange={v => setMeta({ date: v })} className="w-full text-[13px] text-foreground outline-none focus:bg-muted/50 rounded px-1" />
                    <Pencil className="h-3 w-3 text-muted-foreground/40 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </dd>
                </div>
              )}

              {m.date_time && (
                <div className="group flex flex-col sm:flex-row sm:items-center px-4 py-3 hover:bg-muted/20 transition-colors duration-200">
                  <dt className="flex items-center gap-1.5 w-full sm:w-44 text-[10px] font-bold uppercase tracking-wider text-muted-foreground select-none">
                    <CalendarClock className="h-3 w-3 text-violet-500" />
                    Time
                  </dt>
                  <dd className="mt-1 sm:mt-0 flex-1 flex items-center gap-2">
                    <EditableText value={m.date_time} onChange={v => setMeta({ date_time: v })} className="w-full text-[13px] text-foreground outline-none focus:bg-muted/50 rounded px-1" />
                    <Pencil className="h-3 w-3 text-muted-foreground/40 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </dd>
                </div>
              )}

              {m.mode && (
                <div className="group flex flex-col sm:flex-row sm:items-center px-4 py-3 bg-muted/10 hover:bg-muted/25 transition-colors duration-200">
                  <dt className="flex items-center gap-1.5 w-full sm:w-44 text-[10px] font-bold uppercase tracking-wider text-muted-foreground select-none">
                    <ShieldAlert className="h-3 w-3 text-violet-500" />
                    Mode
                  </dt>
                  <dd className="mt-1 sm:mt-0 flex-1 flex items-center gap-2">
                    <EditableText value={m.mode} onChange={v => setMeta({ mode: v })} className="w-full text-[13px] text-foreground outline-none focus:bg-muted/50 rounded px-1" />
                    <Pencil className="h-3 w-3 text-muted-foreground/40 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </dd>
                </div>
              )}

              {m.duration && (
                <div className="group flex flex-col sm:flex-row sm:items-center px-4 py-3 hover:bg-muted/20 transition-colors duration-200">
                  <dt className="flex items-center gap-1.5 w-full sm:w-44 text-[10px] font-bold uppercase tracking-wider text-muted-foreground select-none">
                    <CalendarClock className="h-3 w-3 text-violet-500" />
                    Duration
                  </dt>
                  <dd className="mt-1 sm:mt-0 flex-1 flex items-center gap-2">
                    <EditableText value={m.duration} onChange={v => setMeta({ duration: v })} className="w-full text-[13px] text-foreground outline-none focus:bg-muted/50 rounded px-1" />
                    <Pencil className="h-3 w-3 text-muted-foreground/40 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </dd>
                </div>
              )}

              {m.attendees.length > 0 && (
                <div className="group flex flex-col sm:flex-row sm:items-start px-4 py-3 bg-muted/10 hover:bg-muted/25 transition-colors duration-200">
                  <dt className="flex items-center gap-1.5 w-full sm:w-44 text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-1 select-none">
                    <Users className="h-3.5 w-3.5 text-violet-500" />
                    Attendees
                  </dt>
                  <dd className="mt-1 sm:mt-0 flex-1 flex flex-wrap gap-2 items-center">
                    {m.attendees.map((attendee, idx) => {
                      const initials = attendee.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || '?'
                      const isHost = attendee.role.toLowerCase().includes('host') || attendee.role.toLowerCase().includes('facilitator')
                      return (
                        <div key={idx} className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card pl-1 pr-2.5 py-0.5 text-xs shadow-sm hover:border-violet-500/20 transition-colors dark:border-white/5 dark:bg-[#151728]">
                          <div className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-tr from-violet-500 to-indigo-500 text-[9px] font-bold text-white uppercase">
                            {initials}
                          </div>
                          <span className="font-semibold text-foreground/80">{attendee.name}</span>
                          <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide uppercase ${
                            isHost
                              ? 'bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400'
                              : 'bg-teal-500/10 text-teal-600 dark:bg-teal-500/20 dark:text-teal-400'
                          }`}>
                            {isHost ? 'Host' : 'Participant'}
                          </span>
                        </div>
                      )
                    })}
                  </dd>
                </div>
              )}

              {generatedMOM.agenda_items.length > 0 && (
                <div className="group flex flex-col sm:flex-row sm:items-start px-4 py-3 hover:bg-muted/20 transition-colors duration-200">
                  <dt className="flex items-center gap-1.5 w-full sm:w-44 text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-1 select-none">
                    <ListChecks className="h-3.5 w-3.5 text-violet-500" />
                    Agenda
                  </dt>
                  <dd className="mt-1 sm:mt-0 flex-1 flex items-center gap-2">
                    <EditableText value={generatedMOM.agenda_items.join(', ')} onChange={v => setMom({ agenda_items: splitList(v) })} className="w-full text-[13px] text-foreground outline-none focus:bg-muted/50 rounded px-1" />
                    <Pencil className="h-3 w-3 text-muted-foreground/40 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </dd>
                </div>
              )}

            </dl>
          </div>

          {/* Executive Summary */}
          {generatedMOM.executive_summary && (
            <div className="transition-all duration-300">
              <SectionTitle
                title="Executive Summary"
                icon={Sparkles}
                accentColor="bg-violet-500"
                collapsible
                collapsed={collapsedSections['exec']}
                onToggle={() => toggleSection('exec')}
                previewText={generatedMOM.executive_summary}
              />
              
              {!collapsedSections['exec'] && (
                <div className="mt-3 relative rounded-xl border border-violet-500/20 bg-violet-500/5 p-4 dark:bg-violet-500/8 transition-all duration-300">
                  
                  {/* AI Generated Frosted Shimmer Badge */}
                  <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-white/40 dark:bg-white/10 px-2 py-0.5 text-[9px] font-bold tracking-wider text-violet-700 dark:text-violet-300 uppercase shadow-sm select-none animate-shimmer-glow border border-violet-500/10">
                    <Sparkles className="h-2.5 w-2.5" />
                    AI Generated
                  </div>

                  {isEditingExec ? (
                    <div className="space-y-2 mt-2">
                      <textarea
                        ref={execTextareaRef}
                        value={generatedMOM.executive_summary}
                        onChange={e => setMom({ executive_summary: e.target.value })}
                        className="w-full min-h-[120px] rounded-xl border border-violet-500/40 bg-card p-3 text-sm leading-relaxed outline-none focus:ring-1 focus:ring-violet-500 shadow-inner"
                      />
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setIsEditingExec(false)}>Cancel</Button>
                        <Button size="sm" className="bg-violet-600 hover:bg-violet-700" onClick={() => setIsEditingExec(false)}>Save</Button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => setIsEditingExec(true)}
                      className="group cursor-pointer pr-24 text-[13.5px] leading-relaxed text-foreground/90 font-medium py-1 select-text"
                    >
                      <p className="inline pr-2">{generatedMOM.executive_summary}</p>
                      <span className="inline-flex items-center gap-1 rounded bg-violet-500/10 text-violet-600 dark:text-violet-400 opacity-0 group-hover:opacity-100 transition-opacity px-1 py-0.5 text-[10px]">
                        <Pencil className="h-2.5 w-2.5" />
                        Edit
                      </span>
                    </div>
                  )}

                  <div className="mt-4 flex justify-between items-center text-[10px] text-muted-foreground select-none">
                    <span>Click paragraph to edit details</span>
                    <span className="font-semibold">{wordCount} words</span>
                  </div>

                </div>
              )}
            </div>
          )}

          {/* Key Discussions */}
          {generatedMOM.key_discussions.length > 0 && (
            <div className="transition-all duration-300">
              <SectionTitle
                title="Key Discussions"
                icon={ListChecks}
                accentColor="bg-teal-500"
                collapsible
                collapsed={collapsedSections['discussions']}
                onToggle={() => toggleSection('discussions')}
                previewText={generatedMOM.key_discussions.map(d => d.topic).join(' · ')}
              />
              
              {!collapsedSections['discussions'] && (
                <div className="mt-3 space-y-4">
                  {generatedMOM.key_discussions.map((d, index) => (
                    <div
                      key={`discussion-${index}`}
                      className="group relative rounded-xl border border-border/80 bg-card p-4 hover:shadow-soft transition-all duration-300 dark:border-white/10 dark:bg-[#151728] border-l-4 border-l-violet-500"
                    >
                      <div className="flex justify-between items-start gap-4">
                        <div className="space-y-1 flex-1">
                          
                          {/* Topic title with speaker chip */}
                          <div className="flex flex-wrap items-center gap-2">
                            <EditableText
                              className="text-[14.5px] font-extrabold text-[#1A1A2E] dark:text-white/90 outline-none focus:bg-muted/40 rounded px-1"
                              value={d.topic}
                              onChange={value => updateDiscussion(generatedMOM, updateGeneratedMOM, index, { topic: value })}
                            />
                            
                            <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground select-none">
                              Speaker: AI Extract
                            </span>
                          </div>

                          <EditableArea
                            className="mt-2 text-[13px] leading-relaxed text-foreground/80 outline-none focus:bg-muted/40 rounded px-1 min-h-[60px]"
                            value={d.summary}
                            onChange={value => updateDiscussion(generatedMOM, updateGeneratedMOM, index, { summary: value })}
                          />

                        </div>

                        {/* Hover Edit Action */}
                        <div className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <Button size="xs" variant="ghost" className="h-6 w-6 p-0 rounded-full hover:bg-muted">
                            <Pencil className="h-3 w-3 text-muted-foreground" />
                          </Button>
                        </div>
                      </div>

                      {/* Teal Outcome Pill Badge */}
                      {d.outcome && (
                        <div className="mt-3 flex items-center">
                          <span className="inline-flex items-center rounded-lg bg-teal-500/10 border border-teal-500/20 px-2.5 py-1 text-xs font-semibold text-teal-600 dark:text-teal-400 select-none">
                            Outcome: {d.outcome}
                          </span>
                        </div>
                      )}

                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Decisions Made Section */}
          <div className="transition-all duration-300">
            <SectionTitle
              title="Decisions Made"
              icon={CheckCircle2}
              accentColor="bg-teal-500"
              collapsible
              collapsed={collapsedSections['decisions']}
              onToggle={() => toggleSection('decisions')}
              previewText={generatedMOM.decisions.map(d => d.decision).join(' · ')}
            />

            {!collapsedSections['decisions'] && (
              <div className="mt-3 space-y-3">
                {generatedMOM.decisions.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 rounded-xl border border-dashed border-border/80 bg-card text-center dark:border-white/10 dark:bg-[#151728]/50">
                    <p className="text-xs text-muted-foreground">No decisions captured in this meeting.</p>
                    <Button size="xs" variant="outline" className="mt-3 border-violet-500/40 text-violet-600 dark:text-violet-400 gap-1 rounded-xl" onClick={addDecisionItem}>
                      <Plus className="h-3 w-3" />
                      Add Decision
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2">
                      {generatedMOM.decisions.map((d, index) => (
                        <div
                          key={`decision-${index}`}
                          className="group relative rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 hover:shadow-soft transition-all duration-300 dark:bg-emerald-500/8 dark:border-emerald-500/10"
                        >
                          <div className="flex items-start gap-3">
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                            <div className="min-w-0 flex-1 space-y-2">
                              
                              <EditableArea
                                className="text-[13.5px] font-bold leading-relaxed outline-none focus:bg-muted/40 rounded px-1"
                                value={d.decision}
                                onChange={value => updateDecision(generatedMOM, updateGeneratedMOM, index, { decision: value })}
                              />

                              <div className="flex flex-wrap items-center gap-4 text-xs">
                                {d.decided_by && (
                                  <div className="flex items-center gap-1">
                                    <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider select-none">Decided by:</span>
                                    <span className="inline-flex items-center rounded-full bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-400">
                                      <EditableText
                                        value={d.decided_by}
                                        onChange={value => updateDecision(generatedMOM, updateGeneratedMOM, index, { decided_by: value })}
                                        className="text-[10px] font-bold w-16 focus:bg-muted rounded"
                                      />
                                    </span>
                                  </div>
                                )}
                                
                                {d.rationale && (
                                  <div className="flex items-center gap-1">
                                    <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider select-none">Rationale:</span>
                                    <EditableText
                                      className="text-[11px] text-muted-foreground/90 font-medium max-w-[280px] focus:bg-muted rounded pl-1"
                                      value={d.rationale}
                                      onChange={value => updateDecision(generatedMOM, updateGeneratedMOM, index, { rationale: value })}
                                    />
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Delete/Edit Decision button */}
                            <button
                              onClick={() => {
                                const newDecisions = generatedMOM.decisions.filter((_, i) => i !== index)
                                setMom({ decisions: newDecisions })
                                notify('Decision removed.')
                              }}
                              className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0 text-muted-foreground/60 hover:text-red-500 text-xs p-1"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end mt-2">
                      <Button size="xs" variant="outline" className="border-violet-500/40 text-violet-600 dark:text-violet-400 gap-1 rounded-xl" onClick={addDecisionItem}>
                        <Plus className="h-3 w-3" />
                        Add Decision
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Action Items with Group Accordions & Manual enrichment */}
          <div className="transition-all duration-300">
            <SectionTitle
              title="Action Items"
              icon={ClipboardCheck}
              accentColor="bg-amber-500"
              collapsible
              collapsed={collapsedSections['action-items']}
              onToggle={() => toggleSection('action-items')}
              previewText={`${generatedMOM.action_items.length} tasks assigned`}
            />

            {!collapsedSections['action-items'] && (
              <div className="mt-3 space-y-4">
                {generatedMOM.action_items.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 rounded-xl border border-dashed border-border/80 bg-card text-center dark:border-white/10 dark:bg-[#151728]/50">
                    <p className="text-xs text-muted-foreground">No pending action items assigned.</p>
                    <Button size="xs" variant="outline" className="mt-3 border-violet-500/40 text-violet-600 dark:text-violet-400 gap-1 rounded-xl" onClick={addActionItem}>
                      <Plus className="h-3 w-3" />
                      Add Action Item
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {generatedMOM.action_items.map((item, index) => (
                        <div
                          key={index}
                          className="group relative space-y-2.5 rounded-xl border border-border bg-card p-3.5 hover:shadow-soft transition-all duration-300 dark:border-white/10 dark:bg-[#151728]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 flex-1">
                              <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white ${priorityBg(item.priority)}`}>
                                {index + 1}
                              </span>
                              <EditableText
                                className="min-w-0 flex-1 text-[13px] font-bold leading-snug outline-none focus:bg-muted/40 rounded px-1"
                                value={item.task}
                                onChange={value => updateActionAt(generatedMOM, setMom, index, { task: value })}
                              />
                            </div>

                            <div className="shrink-0 flex items-center gap-1.5">
                              <PremiumSelect
                                size="pill"
                                className={`h-5 shrink-0 text-[10px] font-bold ${priorityPillClass(item.priority)}`}
                                value={item.priority}
                                onChange={event => updateActionAt(generatedMOM, setMom, index, { priority: event.target.value as MOMActionItem['priority'] })}
                                title="Change priority"
                              >
                                <option>High</option>
                                <option>Medium</option>
                                <option>Low</option>
                              </PremiumSelect>
                              
                              <button
                                onClick={() => {
                                  const newItems = generatedMOM.action_items.filter((_, i) => i !== index)
                                  setMom({ action_items: newItems })
                                  notify('Action Item removed.')
                                }}
                                className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground/60 hover:text-red-500 text-xs p-0.5"
                              >
                                ✕
                              </button>
                            </div>
                          </div>

                          {/* Assignee & Due Date Pill Chips */}
                          <div className="flex flex-wrap gap-2 pl-7 text-[11px]">
                            <div className="flex items-center gap-1.5 rounded-full bg-violet-500/10 px-2.5 py-0.5 text-violet-600 dark:text-violet-400">
                              <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-violet-500 text-[8px] font-bold text-white uppercase">
                                {(item.owner || '?')[0].toUpperCase()}
                              </span>
                              <EditableText
                                value={item.owner}
                                onChange={value => updateActionAt(generatedMOM, setMom, index, { owner: value })}
                                className="w-16 focus:bg-muted text-[10px] font-bold rounded"
                              />
                            </div>

                            <div className="flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/30 px-2.5 py-0.5 text-muted-foreground">
                              <CalendarClock className="h-2.5 w-2.5 shrink-0" />
                              <EditableText
                                value={item.due_date}
                                onChange={value => updateActionAt(generatedMOM, setMom, index, { due_date: value })}
                                className="w-16 focus:bg-muted text-[10px] rounded"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end mt-2">
                      <Button size="xs" variant="outline" className="border-violet-500/40 text-violet-600 dark:text-violet-400 gap-1 rounded-xl" onClick={addActionItem}>
                        <Plus className="h-3 w-3" />
                        Add Action Item
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Requirements Captured section */}
          <div className="transition-all duration-300">
            <SectionTitle
              title="Requirements Captured"
              icon={ShieldAlert}
              accentColor="bg-violet-500"
              collapsible
              collapsed={collapsedSections['requirements']}
              onToggle={() => toggleSection('requirements')}
              previewText={`${generatedMOM.requirements_captured?.length || 0} items documented`}
            />

            {!collapsedSections['requirements'] && (
              <div className="mt-3 space-y-3">
                {(!generatedMOM.requirements_captured || generatedMOM.requirements_captured.length === 0) ? (
                  <div className="flex flex-col items-center justify-center p-8 rounded-xl border border-dashed border-border/80 bg-card text-center dark:border-white/10 dark:bg-[#151728]/50">
                    <p className="text-xs text-muted-foreground">No specific project requirements captured.</p>
                    <Button size="xs" variant="outline" className="mt-3 border-violet-500/40 text-violet-600 dark:text-violet-400 gap-1 rounded-xl" onClick={addRequirementItem}>
                      <Plus className="h-3 w-3" />
                      Add Requirement
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-border/60 dark:divide-white/10 border border-border rounded-xl bg-card overflow-hidden shadow-sm dark:border-white/10 dark:bg-[#151728]">
                      {generatedMOM.requirements_captured.map((req, idx) => (
                        <div key={req.id} className="group flex items-center justify-between gap-4 px-4 py-3 hover:bg-muted/10 transition-colors duration-200">
                          <div className="flex items-center gap-3 flex-1">
                            <span className="text-[11px] font-bold text-muted-foreground">{idx + 1}.</span>
                            <EditableText
                              className="text-[13px] font-medium text-foreground outline-none focus:bg-muted/50 rounded px-1.5 py-0.5 flex-1"
                              value={req.requirement}
                              onChange={val => {
                                const list = (generatedMOM.requirements_captured || []).map(r => r.id === req.id ? { ...r, requirement: val } : r)
                                setMom({ requirements_captured: list })
                              }}
                            />
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <PremiumSelect
                              size="pill"
                              className={`h-5 text-[10px] font-bold ${priorityPillClass(req.priority)}`}
                              value={req.priority}
                              onChange={e => {
                                const list = (generatedMOM.requirements_captured || []).map(r => r.id === req.id ? { ...r, priority: e.target.value as MOMRequirement['priority'] } : r)
                                setMom({ requirements_captured: list })
                              }}
                              title="Requirement priority"
                            >
                              <option>High</option>
                              <option>Medium</option>
                              <option>Low</option>
                            </PremiumSelect>

                            <button
                              onClick={() => {
                                const list = (generatedMOM.requirements_captured || []).filter(r => r.id !== req.id)
                                setMom({ requirements_captured: list })
                                notify('Requirement removed.')
                              }}
                              className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground/60 hover:text-red-500 text-xs p-1"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end mt-2">
                      <Button size="xs" variant="outline" className="border-violet-500/40 text-violet-600 dark:text-violet-400 gap-1 rounded-xl" onClick={addRequirementItem}>
                        <Plus className="h-3 w-3" />
                        Add Requirement
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Risks & Concerns */}
          {generatedMOM.risks_and_concerns.length > 0 && (
            <div className="transition-all duration-300">
              <SectionTitle
                title="Risks & Concerns"
                icon={ShieldAlert}
                accentColor="bg-red-500"
                collapsible
                collapsed={collapsedSections['risks']}
                onToggle={() => toggleSection('risks')}
                previewText={generatedMOM.risks_and_concerns.map(r => r.risk).join(' · ')}
              />
              
              {!collapsedSections['risks'] && (
                <div className="mt-3 space-y-3">
                  {generatedMOM.risks_and_concerns.map((r, index) => (
                    <div key={`risk-${index}`} className="rounded-xl border border-red-500/10 bg-red-500/5 p-4 dark:bg-red-500/8">
                      <EditableArea
                        className="text-[13.5px] font-bold leading-relaxed outline-none focus:bg-muted/40 rounded px-1 min-h-[40px]"
                        value={r.risk}
                        onChange={value => updateRisk(generatedMOM, setMom, index, { risk: value })}
                      />
                      <div className="mt-2.5 flex flex-wrap gap-4 text-xs pl-1">
                        {r.raised_by && (
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider select-none">Raised by:</span>
                            <EditableText
                              className="text-[11px] font-bold text-foreground focus:bg-muted rounded pl-1"
                              value={r.raised_by}
                              onChange={value => updateRisk(generatedMOM, setMom, index, { raised_by: value })}
                            />
                          </div>
                        )}
                        {r.impact && (
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider select-none">Impact:</span>
                            <EditableText
                              className="text-[11px] italic text-muted-foreground focus:bg-muted rounded pl-1"
                              value={r.impact}
                              onChange={value => updateRisk(generatedMOM, setMom, index, { impact: value })}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Next Steps */}
          {generatedMOM.next_steps && (
            <div className="transition-all duration-300">
              <SectionTitle
                title="Next Steps"
                icon={CalendarClock}
                accentColor="bg-violet-500"
                collapsible
                collapsed={collapsedSections['nextSteps']}
                onToggle={() => toggleSection('nextSteps')}
                previewText={generatedMOM.next_steps}
              />
              
              {!collapsedSections['nextSteps'] && (
                <div className="mt-3 rounded-xl border border-border bg-card p-4 dark:border-white/10 dark:bg-[#151728]">
                  <EditableArea
                    className="text-[13.5px] leading-relaxed text-foreground/80 outline-none focus:bg-muted/40 rounded p-1 min-h-[60px]"
                    value={generatedMOM.next_steps}
                    onChange={value => setMom({ next_steps: value })}
                  />
                </div>
              )}
            </div>
          )}

          {/* Next Meeting Decision Footer Row */}
          <div className="mt-6 border-t border-border/80 pt-4 flex flex-wrap items-center justify-between gap-4 text-xs font-semibold text-muted-foreground dark:border-white/10 select-none">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-violet-500 shrink-0" />
              <span>Next Meeting Date &amp; Time:</span>
              <EditableText
                className="text-foreground border border-border rounded px-2.5 py-1 font-bold outline-none hover:border-violet-500/20 focus:border-violet-500 dark:border-white/10 dark:bg-[#151728]"
                value={generatedMOM.next_meeting || 'Not decided'}
                onChange={value => setMom({ next_meeting: value || null })}
              />
            </div>

            <div className="text-right text-[10px] font-medium opacity-60">
              Generated by Meeting 360 | Page 1 of 1
            </div>
          </div>

          {/* AI Clarification and Low Confidence Review Panel */}
          {(generatedMOM.clarification_questions.length > 0 || generatedMOM.low_confidence_items.length > 0) && (
            <div className="mt-6 rounded-xl border border-amber-500/20 bg-amber-500/5 p-5 dark:bg-amber-500/8 shadow-inner">
              {generatedMOM.clarification_questions.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                      <Sparkles className="h-4 w-4 animate-pulse shrink-0" />
                      <p className="text-xs font-bold uppercase tracking-wider select-none">
                        Clarification Questions ({generatedMOM.clarification_questions.length})
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => importClarificationQuestions(generatedMOM.clarification_questions.map(q => q.question))}
                      className="h-7 text-xs border-amber-500/40 text-amber-700 hover:bg-amber-100 bg-amber-500/10 hover:bg-amber-500/20"
                    >
                      Answer Questions
                    </Button>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {generatedMOM.clarification_questions.map((q, i) => (
                      <li key={i} className="text-[12px] leading-relaxed text-amber-700/90 dark:text-amber-300/90">
                        • <span className="font-semibold">{q.question}</span>{q.context ? <span className="ml-1 opacity-60">({q.context})</span> : null}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {generatedMOM.low_confidence_items.length > 0 && (
                <div className={generatedMOM.clarification_questions.length > 0 ? 'mt-4 border-t border-amber-500/10 pt-4' : ''}>
                  <p className="text-xs font-bold text-amber-600 dark:text-amber-500 uppercase tracking-wider select-none">Low confidence items — verify before distributing:</p>
                  <ul className="mt-2 space-y-1.5">
                    {generatedMOM.low_confidence_items.map((item, i) => (
                      <li key={i} className="text-[12px] leading-relaxed text-amber-700/80 dark:text-amber-400">
                        • <span className="font-semibold">{item.topic}</span>{item.note ? `: ${item.note}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

        </div>
      </div>

    </section>
  )
}

// ── UI primitives ────────────────────────────────────────────────────────────

function SectionTitle({
  title,
  icon: Icon,
  collapsible,
  collapsed,
  onToggle,
  accentColor = 'bg-primary',
  previewText = ''
}: {
  title: string
  icon?: ComponentType<{ className?: string }>
  collapsible?: boolean
  collapsed?: boolean
  onToggle?: () => void
  accentColor?: string
  previewText?: string
}) {
  return (
    <div
      onClick={collapsible ? onToggle : undefined}
      className={`mt-6 flex items-center justify-between gap-4 border border-border/80 bg-card p-3 rounded-xl select-none transition-all duration-300 dark:border-white/10 dark:bg-[#151728] ${
        collapsible ? 'cursor-pointer hover:bg-muted/10' : ''
      }`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {/* Accent indicator bar */}
        <div className={`h-6 w-1 rounded ${accentColor} shrink-0`} />
        
        {Icon && <Icon className="h-4 w-4 shrink-0 text-foreground/80" />}
        
        <span className="text-xs font-extrabold uppercase tracking-widest text-foreground">{title}</span>
        
        {collapsed && previewText && (
          <span className="hidden sm:inline text-xs text-muted-foreground/60 truncate max-w-sm font-medium border-l border-border pl-3 ml-1">
            {previewText}
          </span>
        )}
      </div>

      {collapsible && onToggle && (
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground/80 transition-transform duration-250 ${collapsed ? '-rotate-90' : 'rotate-0'}`} />
      )}
    </div>
  )
}

function EditableText({ value, onChange, className = '' }: { value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <input
      className={`bg-transparent outline-none border border-transparent hover:border-border/30 focus:border-violet-500/40 focus:bg-muted/30 transition-colors ${className}`}
      value={value}
      onChange={event => onChange(event.target.value)}
    />
  )
}

function EditableArea({ value, onChange, className = '' }: { value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <textarea
      className={`w-full resize-none overflow-hidden bg-transparent outline-none border border-transparent hover:border-border/30 focus:border-violet-500/40 focus:bg-muted/30 transition-colors ${className}`}
      value={value}
      onChange={event => onChange(event.target.value)}
      rows={Math.max(1, value.split('\n').length)}
      onInput={e => {
        const target = e.target as HTMLTextAreaElement
        target.style.height = 'auto'
        target.style.height = `${target.scrollHeight}px`
      }}
    />
  )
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
