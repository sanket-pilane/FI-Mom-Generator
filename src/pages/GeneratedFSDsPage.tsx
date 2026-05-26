import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cloud,
  CloudOff,
  Download,
  Edit2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PremiumSelect } from '../components/ui/premium-select'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useFSDArchiveStore, type FSDRecord } from '../store/fsdArchiveStore'
import { fetchCloudFSDs, isCloudFSDsConfigured, saveFSDToCloud } from '../utils/cloudFsds'
import { exportFSDToPDF, exportFSDToDOCX } from '../utils/fsdExport'
import type { FSDDocument, FSDRequirement } from '../utils/baAi'

// ── Helpers ───────────────────────────────────────────────────────────────────

function PriorityBadge({ priority }: { priority: string }) {
  const cls =
    priority === 'High'
      ? 'text-red-400 bg-red-500/15 border border-red-500/20'
      : priority === 'Medium'
        ? 'text-amber-400 bg-amber-500/15 border border-amber-500/20'
        : 'text-green-400 bg-green-500/15 border border-green-500/20'
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      {priority}
    </span>
  )
}

function fmtDate(ts: number) {
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(ts)
}

function reqCount(fsd: FSDDocument) {
  return (
    fsd.functionalRequirements.length +
    fsd.businessRules.length +
    fsd.nonFunctionalRequirements.length +
    fsd.integrationRequirements.length
  )
}

// ── Inline editable primitives ─────────────────────────────────────────────────

function EField({ value, onChange, isEditing, placeholder }: { value: string; onChange: (v: string) => void; isEditing: boolean; placeholder?: string }) {
  if (!isEditing) return <span className="text-xs text-foreground/90">{value || <span className="italic text-muted-foreground/40">—</span>}</span>
  return <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="w-full rounded border border-border/60 bg-background/50 px-2 py-0.5 text-xs text-foreground outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20" />
}

function EText({ value, onChange, isEditing }: { value: string; onChange: (v: string) => void; isEditing: boolean }) {
  if (!isEditing) return <p className="text-xs leading-relaxed text-foreground/80">{value || <span className="italic text-muted-foreground/40">—</span>}</p>
  return <textarea value={value} onChange={e => onChange(e.target.value)} rows={3} className="w-full resize-y rounded border border-border/60 bg-background/50 px-2 py-1.5 text-xs leading-relaxed text-foreground outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20" />
}

function EList({ items, onChange, isEditing, bullet, placeholder }: { items: string[]; onChange: (v: string[]) => void; isEditing: boolean; bullet?: React.ReactNode; placeholder?: string }) {
  if (!isEditing) {
    if (!items.length) return <p className="text-xs italic text-muted-foreground/60">None specified.</p>
    return <ul className="space-y-1">{items.map((item, i) => <li key={i} className="flex gap-2 text-xs text-foreground/80">{bullet ?? <span className="mt-0.5 text-muted-foreground/50">•</span>}{item}</li>)}</ul>
  }
  return (
    <div className="space-y-1">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-1">
          <input value={item} onChange={e => { const n = [...items]; n[i] = e.target.value; onChange(n) }} placeholder={placeholder} className="flex-1 rounded border border-border/60 bg-background/50 px-2 py-0.5 text-xs text-foreground outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20" />
          <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, ''])} className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors"><Plus className="h-3 w-3" />Add item</button>
    </div>
  )
}

// ── Collapsible section ────────────────────────────────────────────────────────

function Section({ title, count, open, onToggle, children }: { title: string; count?: number; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/50 bg-card/35">
      <button className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-muted/30 transition-colors" onClick={onToggle} type="button">
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{title}</span>
        <div className="flex items-center gap-2">
          {count != null && <Badge variant="secondary" className="rounded-full text-[10px]">{count}</Badge>}
          {open ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
        </div>
      </button>
      {open && <div className="px-4 pb-4 pt-0">{children}</div>}
    </div>
  )
}

// ── Requirements mini-table ────────────────────────────────────────────────────

function ReqMiniTable({ reqs, onChange, isEditing }: { reqs: FSDRequirement[]; onChange?: (r: FSDRequirement[]) => void; isEditing: boolean }) {
  if (!reqs.length && !isEditing) return <p className="text-xs italic text-muted-foreground/60">None.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead><tr className="border-b border-border/50">
          <th className="w-20 pb-1.5 pr-3 text-left font-semibold text-muted-foreground">ID</th>
          <th className="w-1/3 pb-1.5 pr-3 text-left font-semibold text-muted-foreground">Description</th>
          <th className="pb-1.5 pr-3 text-left font-semibold text-muted-foreground">Acceptance Criteria</th>
          <th className="w-20 pb-1.5 text-left font-semibold text-muted-foreground">Priority</th>
        </tr></thead>
        <tbody>
          {reqs.map((req, i) => (
            <tr key={req.id} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
              <td className="w-20 py-1.5 pr-3 align-top">
                {isEditing && onChange ? <input value={req.id} onChange={e => { const n = [...reqs]; n[i] = { ...req, id: e.target.value }; onChange(n) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 font-mono text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="font-mono text-muted-foreground">{req.id}</span>}
              </td>
              <td className="w-1/3 py-1.5 pr-3 align-top">
                {isEditing && onChange ? <textarea value={req.description} onChange={e => { const n = [...reqs]; n[i] = { ...req, description: e.target.value }; onChange(n) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-foreground/90">{req.description}</span>}
              </td>
              <td className="py-1.5 pr-3 align-top">
                {isEditing && onChange ? <textarea value={req.acceptanceCriteria.join('\n')} onChange={e => { const n = [...reqs]; n[i] = { ...req, acceptanceCriteria: e.target.value.split('\n').filter(Boolean) }; onChange(n) }} rows={2} placeholder="One per line" className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : req.acceptanceCriteria.length > 0 ? <ul className="space-y-0.5">{req.acceptanceCriteria.map((ac, j) => <li key={j} className="flex gap-1.5 text-muted-foreground"><span className="shrink-0 text-muted-foreground/60">•</span>{ac}</li>)}</ul> : <span className="italic text-muted-foreground/60">—</span>}
              </td>
              <td className="w-20 py-1.5 align-top">
                {isEditing && onChange ? (
                  <PremiumSelect
                    size="sm"
                    value={req.priority}
                    onChange={e => { const n = [...reqs]; n[i] = { ...req, priority: e.target.value as FSDRequirement['priority'] }; onChange(n) }}
                  >
                    <option>High</option>
                    <option>Medium</option>
                    <option>Low</option>
                  </PremiumSelect>
                ) : <PriorityBadge priority={req.priority} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {isEditing && onChange && (
        <button type="button" onClick={() => onChange([...reqs, { id: `REQ-${reqs.length + 1}`, description: '', acceptanceCriteria: [], priority: 'Medium' }])} className="mt-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors"><Plus className="h-3 w-3" />Add requirement</button>
      )}
    </div>
  )
}

// ── FSD detail panel ──────────────────────────────────────────────────────────

function FSDDetailPanel({
  record,
  onClose,
  onUpdated,
}: {
  record: FSDRecord
  onClose: () => void
  onUpdated: (patch: Partial<FSDRecord>) => void
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editFsd, setEditFsd] = useState<FSDDocument>(() => JSON.parse(JSON.stringify(record.fsd)))
  const [openSections, setOpenSections] = useState<Set<string>>(new Set(['doc_control', 'background', 'scope', 'assumptions', 'stakeholders', 'functional']))
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState('')

  const display = isEditing ? editFsd : record.fsd

  const ef = <K extends keyof FSDDocument>(key: K, value: FSDDocument[K]) =>
    setEditFsd(prev => ({ ...prev, [key]: value }))

  const efDocInfo = (patch: Partial<FSDDocument['docInfo']>) =>
    setEditFsd(prev => ({ ...prev, docInfo: { ...prev.docInfo, ...patch } }))

  const efScope = (patch: Partial<FSDDocument['scope']>) =>
    setEditFsd(prev => ({ ...prev, scope: { ...prev.scope, ...patch } }))

  const toggle = (id: string) => {
    setOpenSections(prev => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  const handleSave = () => {
    onUpdated({ fsd: editFsd, title: editFsd.docInfo.title || record.title })
    setIsEditing(false)
  }

  const handleCancel = () => {
    setEditFsd(JSON.parse(JSON.stringify(record.fsd)))
    setIsEditing(false)
  }

  const handleExportPDF = async () => {
    try { await exportFSDToPDF(record.fsd) }
    catch (err) { console.error(err) }
  }

  const handleExportDOCX = async () => {
    try { await exportFSDToDOCX(record.fsd) }
    catch (err) { console.error(err) }
  }

  const handleSyncCloud = async () => {
    if (isSyncing) return
    setIsSyncing(true)
    setSyncMsg('')
    try {
      await saveFSDToCloud(record)
      onUpdated({ cloudSyncStatus: 'synced', cloudId: record.id })
      setSyncMsg('Synced to cloud.')
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : String(err))
      onUpdated({ cloudSyncStatus: 'failed', cloudSyncError: String(err) })
    } finally {
      setIsSyncing(false)
    }
  }

  const statusVariant = display.docInfo.status.toLowerCase() === 'draft' ? 'secondary' : display.docInfo.status.toLowerCase() === 'final' ? 'default' : 'outline'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/50 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={onClose} className="shrink-0 rounded p-1 transition-colors hover:bg-muted/50"><X className="h-4 w-4 text-muted-foreground" /></button>
          <div className="min-w-0">
            <span className="block truncate text-sm font-semibold text-foreground">{display.docInfo.title}</span>
            <span className="block text-[11px] text-muted-foreground">{fmtDate(record.createdAt)}</span>
          </div>
          <Badge variant="secondary" className="shrink-0 rounded-full text-[11px]">v{display.docInfo.version}</Badge>
          <Badge variant={statusVariant} className="shrink-0 rounded-full text-[11px]">{display.docInfo.status}</Badge>
          {isEditing && <Badge variant="outline" className="shrink-0 rounded-full border-amber-500/50 text-[11px] text-amber-400">Editing</Badge>}
        </div>
        <div className="flex items-center gap-1.5">
          {isEditing ? (
            <>
              <Button size="sm" className="h-7 gap-1 text-xs" onClick={handleSave}><Save className="h-3 w-3" />Save</Button>
              <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={handleCancel}><X className="h-3 w-3" />Cancel</Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => setIsEditing(true)}><Edit2 className="h-3 w-3" />Edit</Button>
              {isCloudFSDsConfigured() && (
                <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={handleSyncCloud} disabled={isSyncing}>
                  {isSyncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                  {record.cloudSyncStatus === 'synced' ? 'Re-sync' : 'Sync Cloud'}
                </Button>
              )}
              <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={handleExportPDF}><Download className="h-3 w-3" />PDF</Button>
              <Button size="sm" variant="secondary" className="h-7 gap-1 text-xs" onClick={handleExportDOCX}><FileText className="h-3 w-3" />DOCX</Button>
            </>
          )}
        </div>
      </div>

      {syncMsg && (
        <div className="mx-4 mt-2 shrink-0 rounded-lg border border-border/50 bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
          {syncMsg}
        </div>
      )}

      {/* Sections */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-2 p-4">

          {/* Doc Control */}
          <Section title="Document Control" open={openSections.has('doc_control')} onToggle={() => toggle('doc_control')}>
            <div className="grid grid-cols-2 gap-x-8 gap-y-2 pt-1">
              {(['title', 'client', 'preparedFor', 'version', 'date', 'preparedBy', 'status'] as (keyof FSDDocument['docInfo'])[]).map(key => (
                <div key={key} className="flex gap-2 text-xs">
                  <span className="w-24 shrink-0 capitalize font-medium text-muted-foreground">{key.replace(/([A-Z])/g, ' $1')}</span>
                  <EField value={display.docInfo[key]} onChange={v => efDocInfo({ [key]: v })} isEditing={isEditing} placeholder={key} />
                </div>
              ))}
            </div>
          </Section>

          {/* Introduction */}
          <Section title="Introduction" open={openSections.has('background')} onToggle={() => toggle('background')}>
            <div className="space-y-3 pt-1">
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Background</p>
                <EText value={display.background} onChange={v => ef('background', v)} isEditing={isEditing} />
              </div>
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Objectives</p>
                <EList items={display.objectives} onChange={v => ef('objectives', v)} isEditing={isEditing} bullet={<Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/60" />} placeholder="Objective..." />
              </div>
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Definition of Done</p>
                <EList items={display.definitionOfDone} onChange={v => ef('definitionOfDone', v)} isEditing={isEditing} bullet={<Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-500" />} placeholder="Done criterion..." />
              </div>
            </div>
          </Section>

          {/* Scope */}
          <Section title="Scope" open={openSections.has('scope')} onToggle={() => toggle('scope')}>
            <div className="grid gap-4 pt-1 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">In Scope</p>
                <EList items={display.scope.inScope} onChange={v => efScope({ inScope: v })} isEditing={isEditing} bullet={<Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-500" />} placeholder="In-scope item..." />
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Out of Scope</p>
                <EList items={display.scope.outOfScope} onChange={v => efScope({ outOfScope: v })} isEditing={isEditing} bullet={<span className="mt-0.5 h-3.5 w-3.5 shrink-0 text-center text-muted-foreground/60">×</span>} placeholder="Out-of-scope item..." />
              </div>
            </div>
          </Section>

          {/* Assumptions & Design */}
          <Section title="Assumptions & Design Principles" open={openSections.has('assumptions')} onToggle={() => toggle('assumptions')}>
            <div className="grid gap-4 pt-1 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Key Assumptions</p>
                <EList items={display.assumptions} onChange={v => ef('assumptions', v)} isEditing={isEditing} bullet={<span className="mt-0.5 h-3.5 w-3.5 text-center text-muted-foreground/60">→</span>} placeholder="Assumption..." />
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Design Principles</p>
                <EList items={display.designPrinciples} onChange={v => ef('designPrinciples', v)} isEditing={isEditing} bullet={<span className="mt-0.5 h-3.5 w-3.5 text-center text-primary/60">★</span>} placeholder="Design principle..." />
              </div>
            </div>
          </Section>

          {/* Stakeholders */}
          {(display.stakeholders.length > 0 || isEditing) && (
            <Section title="Stakeholders" count={display.stakeholders.length} open={openSections.has('stakeholders')} onToggle={() => toggle('stakeholders')}>
              <div className="overflow-x-auto pt-1">
                <table className="w-full text-xs">
                  <thead><tr className="border-b border-border/50">
                    <th className="w-32 pb-2 pr-3 text-left font-semibold text-muted-foreground">Name / Role</th>
                    <th className="w-1/4 pb-2 pr-3 text-left font-semibold text-muted-foreground">Primary Goals</th>
                    <th className="w-1/4 pb-2 pr-3 text-left font-semibold text-muted-foreground">Key Permissions</th>
                    <th className="pb-2 text-left font-semibold text-muted-foreground">Notes</th>
                  </tr></thead>
                  <tbody>
                    {display.stakeholders.map((s, i) => (
                      <tr key={i} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
                        <td className="w-32 py-2 pr-3 align-top">
                          {isEditing ? <div className="space-y-1"><input value={s.name} onChange={e => { const n = [...editFsd.stakeholders]; n[i] = { ...s, name: e.target.value }; ef('stakeholders', n) }} placeholder="Name" className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] font-medium text-foreground outline-none focus:border-primary/50" /><input value={s.role} onChange={e => { const n = [...editFsd.stakeholders]; n[i] = { ...s, role: e.target.value }; ef('stakeholders', n) }} placeholder="Role" className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[10px] text-muted-foreground outline-none focus:border-primary/50" /></div> : <><span className="font-medium text-foreground/90">{s.name}</span>{s.role && <span className="block text-[10px] text-muted-foreground">{s.role}</span>}</>}
                        </td>
                        <td className="w-1/4 py-2 pr-3 align-top">{isEditing ? <textarea value={s.primaryGoals} onChange={e => { const n = [...editFsd.stakeholders]; n[i] = { ...s, primaryGoals: e.target.value }; ef('stakeholders', n) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-foreground/80">{s.primaryGoals || '—'}</span>}</td>
                        <td className="w-1/4 py-2 pr-3 align-top">{isEditing ? <textarea value={s.keyPermissions} onChange={e => { const n = [...editFsd.stakeholders]; n[i] = { ...s, keyPermissions: e.target.value }; ef('stakeholders', n) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-muted-foreground">{s.keyPermissions || '—'}</span>}</td>
                        <td className="py-2 align-top">{isEditing ? <textarea value={s.notes} onChange={e => { const n = [...editFsd.stakeholders]; n[i] = { ...s, notes: e.target.value }; ef('stakeholders', n) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-muted-foreground">{s.notes || '—'}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {isEditing && <button type="button" onClick={() => ef('stakeholders', [...display.stakeholders, { name: '', role: '', primaryGoals: '', keyPermissions: '', notes: '' }])} className="mt-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors"><Plus className="h-3 w-3" />Add stakeholder</button>}
              </div>
            </Section>
          )}

          {/* Functional Requirements */}
          <Section title="Functional Requirements" count={display.functionalRequirements.length} open={openSections.has('functional')} onToggle={() => toggle('functional')}>
            <div className="pt-1"><ReqMiniTable reqs={display.functionalRequirements} onChange={isEditing ? v => ef('functionalRequirements', v) : undefined} isEditing={isEditing} /></div>
          </Section>

          {/* Business Rules */}
          {(display.businessRules.length > 0 || isEditing) && (
            <Section title="Business Rules" count={display.businessRules.length} open={openSections.has('business_rules')} onToggle={() => toggle('business_rules')}>
              <div className="pt-1"><ReqMiniTable reqs={display.businessRules} onChange={isEditing ? v => ef('businessRules', v) : undefined} isEditing={isEditing} /></div>
            </Section>
          )}

          {/* Non-Functional */}
          {(display.nonFunctionalRequirements.length > 0 || isEditing) && (
            <Section title="Non-Functional Requirements" count={display.nonFunctionalRequirements.length} open={openSections.has('non_functional')} onToggle={() => toggle('non_functional')}>
              <div className="pt-1"><ReqMiniTable reqs={display.nonFunctionalRequirements} onChange={isEditing ? v => ef('nonFunctionalRequirements', v) : undefined} isEditing={isEditing} /></div>
            </Section>
          )}

          {/* Integration */}
          {(display.integrationRequirements.length > 0 || isEditing) && (
            <Section title="Integration Requirements" count={display.integrationRequirements.length} open={openSections.has('integration')} onToggle={() => toggle('integration')}>
              <div className="pt-1"><ReqMiniTable reqs={display.integrationRequirements} onChange={isEditing ? v => ef('integrationRequirements', v) : undefined} isEditing={isEditing} /></div>
            </Section>
          )}

          {/* Open Items */}
          {display.openItems.length > 0 && (
            <Section title="Open Items" count={display.openItems.length} open={openSections.has('open_items')} onToggle={() => toggle('open_items')}>
              <div className="overflow-x-auto pt-1">
                <table className="w-full text-xs">
                  <thead><tr className="border-b border-border/50"><th className="w-16 pb-1.5 pr-3 text-left font-semibold text-muted-foreground">ID</th><th className="pb-1.5 pr-3 text-left font-semibold text-muted-foreground">Item</th><th className="w-28 pb-1.5 pr-3 text-left font-semibold text-muted-foreground">Raised By</th><th className="w-20 pb-1.5 text-left font-semibold text-muted-foreground">Priority</th></tr></thead>
                  <tbody>{display.openItems.map((oi, i) => (
                    <tr key={oi.id} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
                      <td className="w-16 py-1.5 pr-3 align-top"><span className="font-mono text-muted-foreground">{oi.id}</span></td>
                      <td className="py-1.5 pr-3 align-top"><span className="text-foreground/90">{oi.item}</span></td>
                      <td className="w-28 py-1.5 pr-3 align-top"><span className="text-muted-foreground">{oi.raisedBy}</span></td>
                      <td className="w-20 py-1.5 align-top"><PriorityBadge priority={oi.priority} /></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </Section>
          )}

          {/* Sign-off */}
          {display.signOff.length > 0 && (
            <Section title="Sign-off" open={openSections.has('sign_off')} onToggle={() => toggle('sign_off')}>
              <div className="overflow-x-auto pt-1">
                <table className="w-full text-xs">
                  <thead><tr className="border-b border-border/50"><th className="w-32 pb-1.5 pr-3 text-left font-semibold text-muted-foreground">Name</th><th className="w-32 pb-1.5 pr-3 text-left font-semibold text-muted-foreground">Role</th><th className="w-32 pb-1.5 pr-3 text-left font-semibold text-muted-foreground">Date</th><th className="pb-1.5 text-left font-semibold text-muted-foreground">Signature</th></tr></thead>
                  <tbody>{display.signOff.map((so, i) => (
                    <tr key={i} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
                      <td className="w-32 py-1.5 pr-3 font-medium text-foreground/90">{so.name}</td>
                      <td className="w-32 py-1.5 pr-3 text-muted-foreground">{so.role}</td>
                      <td className="w-32 py-1.5 pr-3">{so.date || <span className="italic text-muted-foreground/50">Pending</span>}</td>
                      <td className="py-1.5 text-muted-foreground/60">{so.signature || '—'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </Section>
          )}

        </div>
      </ScrollArea>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function GeneratedFSDsPage() {
  const fsds = useFSDArchiveStore(s => s.fsds)
  const customFolders = useFSDArchiveStore(s => s.customFolders)
  const deleteFSD = useFSDArchiveStore(s => s.deleteFSD)
  const updateFSDRecord = useFSDArchiveStore(s => s.updateFSDRecord)
  const moveFSDToFolder = useFSDArchiveStore(s => s.moveFSDToFolder)
  const renameFolderInAll = useFSDArchiveStore(s => s.renameFolderInAll)
  const deleteFolderAndUngroup = useFSDArchiveStore(s => s.deleteFolderAndUngroup)
  const addCustomFolder = useFSDArchiveStore(s => s.addCustomFolder)
  const upsertFSDs = useFSDArchiveStore(s => s.upsertFSDs)

  const [selectedFolder, setSelectedFolder] = useState<string | null>(null) // null = all
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [newFolderName, setNewFolderName] = useState('')
  const [showNewFolder, setShowNewFolder] = useState(false)
  const [movingId, setMovingId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [isRefreshing, setIsRefreshing] = useState(false)

  const folders = useMemo(() => {
    const fromFsds = new Set<string>()
    fsds.forEach(r => { if (r.folderName) fromFsds.add(r.folderName) })
    return [...new Set([...customFolders, ...Array.from(fromFsds)])].sort()
  }, [fsds, customFolders])

  const filteredFsds = useMemo(() => {
    if (selectedFolder === null) return fsds
    if (selectedFolder === '__uncategorized__') return fsds.filter(r => !r.folderName)
    return fsds.filter(r => r.folderName === selectedFolder)
  }, [fsds, selectedFolder])

  const selectedRecord = useMemo(() => fsds.find(r => r.id === selectedId) ?? null, [fsds, selectedId])

  const notify = (msg: string) => {
    setMessage(msg)
    setTimeout(() => setMessage(''), 3500)
  }

  const handleRefreshCloud = async () => {
    if (!isCloudFSDsConfigured()) { notify('Supabase FSD sync not configured.'); return }
    setIsRefreshing(true)
    try {
      const records = await fetchCloudFSDs()
      upsertFSDs(records)
      notify(`Loaded ${records.length} FSDs from cloud.`)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err))
    } finally {
      setIsRefreshing(false)
    }
  }

  useEffect(() => { handleRefreshCloud() }, [])

  const handleRenameFolder = (oldName: string) => {
    if (!renameValue.trim() || renameValue.trim() === oldName) { setRenamingFolder(null); return }
    renameFolderInAll(oldName, renameValue.trim())
    if (selectedFolder === oldName) setSelectedFolder(renameValue.trim())
    setRenamingFolder(null)
  }

  const handleCreateFolder = () => {
    if (!newFolderName.trim()) return
    addCustomFolder(newFolderName.trim())
    setSelectedFolder(newFolderName.trim())
    setNewFolderName('')
    setShowNewFolder(false)
  }

  const uncategorizedCount = fsds.filter(r => !r.folderName).length

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">

      {/* Folder sidebar */}
      <div className="flex w-52 shrink-0 flex-col border-r border-border/50 bg-card/20">
        <div className="shrink-0 px-4 py-3 border-b border-border/40">
          <h2 className="text-sm font-semibold text-foreground">Generated FSDs</h2>
          <p className="text-[11px] text-muted-foreground">{fsds.length} document{fsds.length !== 1 ? 's' : ''}</p>
        </div>

        <ScrollArea className="min-h-0 flex-1">
          <div className="p-2 space-y-0.5">
            {/* All */}
            <button
              type="button"
              onClick={() => setSelectedFolder(null)}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${selectedFolder === null ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted/30 hover:text-foreground'}`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="flex-1 font-medium">All FSDs</span>
              <span className="rounded-full bg-muted/30 px-1.5 py-0.5 text-[10px] tabular-nums">{fsds.length}</span>
            </button>

            {/* Uncategorized */}
            {uncategorizedCount > 0 && (
              <button
                type="button"
                onClick={() => setSelectedFolder('__uncategorized__')}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${selectedFolder === '__uncategorized__' ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted/30 hover:text-foreground'}`}
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="flex-1">Uncategorized</span>
                <span className="rounded-full bg-muted/30 px-1.5 py-0.5 text-[10px] tabular-nums">{uncategorizedCount}</span>
              </button>
            )}

            {/* Folders */}
            {folders.length > 0 && (
              <div className="pt-1">
                <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/50">Folders</p>
                {folders.map(folder => {
                  const count = fsds.filter(r => r.folderName === folder).length
                  const isActive = selectedFolder === folder
                  return (
                    <div key={folder} className="group relative">
                      {renamingFolder === folder ? (
                        <div className="flex items-center gap-1 px-1 py-1">
                          <input
                            value={renameValue}
                            onChange={e => setRenameValue(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') handleRenameFolder(folder); if (e.key === 'Escape') setRenamingFolder(null) }}
                            autoFocus
                            className="flex-1 rounded border border-primary/50 bg-background/60 px-2 py-0.5 text-xs text-foreground outline-none"
                          />
                          <button type="button" onClick={() => handleRenameFolder(folder)} className="shrink-0 rounded p-0.5 text-primary hover:bg-primary/10"><Check className="h-3 w-3" /></button>
                          <button type="button" onClick={() => setRenamingFolder(null)} className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedFolder(folder)}
                          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${isActive ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted/30 hover:text-foreground'}`}
                        >
                          {isActive ? <FolderOpen className="h-3.5 w-3.5 shrink-0" /> : <Folder className="h-3.5 w-3.5 shrink-0" />}
                          <span className="flex-1 truncate">{folder}</span>
                          <span className="rounded-full bg-muted/30 px-1.5 py-0.5 text-[10px] tabular-nums">{count}</span>
                        </button>
                      )}
                      {/* Hover actions */}
                      {renamingFolder !== folder && (
                        <div className="absolute right-1 top-1 hidden items-center gap-0.5 group-hover:flex">
                          <button
                            type="button"
                            title="Rename folder"
                            onClick={e => { e.stopPropagation(); setRenamingFolder(folder); setRenameValue(folder) }}
                            className="rounded p-0.5 text-muted-foreground/60 hover:bg-muted/50 hover:text-foreground"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete folder (ungroup FSDs)"
                            onClick={e => { e.stopPropagation(); deleteFolderAndUngroup(folder); if (selectedFolder === folder) setSelectedFolder(null) }}
                            className="rounded p-0.5 text-muted-foreground/60 hover:bg-destructive/20 hover:text-destructive"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {/* New folder */}
            {showNewFolder ? (
              <div className="mt-1 flex items-center gap-1 px-1">
                <input
                  value={newFolderName}
                  onChange={e => setNewFolderName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') handleCreateFolder(); if (e.key === 'Escape') setShowNewFolder(false) }}
                  placeholder="Folder name..."
                  autoFocus
                  className="flex-1 rounded border border-border/60 bg-background/60 px-2 py-0.5 text-xs text-foreground outline-none focus:border-primary/50"
                />
                <button type="button" onClick={handleCreateFolder} className="shrink-0 rounded p-0.5 text-primary hover:bg-primary/10"><Check className="h-3 w-3" /></button>
                <button type="button" onClick={() => setShowNewFolder(false)} className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowNewFolder(true)}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-muted-foreground/60 transition-colors hover:bg-muted/20 hover:text-muted-foreground"
              >
                <FolderPlus className="h-3.5 w-3.5 shrink-0" />
                New Folder
              </button>
            )}
          </div>
        </ScrollArea>

        {/* Bottom cloud sync */}
        <div className="shrink-0 border-t border-border/40 p-2">
          <button
            type="button"
            onClick={handleRefreshCloud}
            disabled={isRefreshing}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-muted-foreground transition-colors hover:bg-muted/20 hover:text-foreground disabled:opacity-50"
          >
            {isRefreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" /> : isCloudFSDsConfigured() ? <Cloud className="h-3.5 w-3.5 shrink-0 text-blue-400" /> : <CloudOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40" />}
            {isRefreshing ? 'Syncing...' : 'Sync from Cloud'}
          </button>
        </div>
      </div>

      {/* FSD list */}
      {!selectedRecord ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* List header */}
          <div className="flex shrink-0 items-center justify-between border-b border-border/50 px-4 py-3">
            <h3 className="text-sm font-medium text-foreground">
              {selectedFolder === null ? 'All FSDs' : selectedFolder === '__uncategorized__' ? 'Uncategorized' : selectedFolder}
              <span className="ml-2 text-xs text-muted-foreground">({filteredFsds.length})</span>
            </h3>
            {message && <span className="text-xs text-muted-foreground">{message}</span>}
          </div>

          {filteredFsds.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 py-16">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-muted/30">
                <BookOpen className="h-8 w-8 text-muted-foreground/30" />
              </div>
              <div className="space-y-1 text-center">
                <p className="text-sm font-medium text-muted-foreground">No FSDs here</p>
                <p className="text-xs text-muted-foreground/60">
                  {selectedFolder ? 'This folder is empty.' : 'Generate an FSD from a Requirement Gathering session.'}
                </p>
              </div>
            </div>
          ) : (
            <ScrollArea className="min-h-0 flex-1">
              <div className="space-y-2 p-4">
                {filteredFsds.map(record => (
                  <div
                    key={record.id}
                    className="group relative flex cursor-pointer items-start gap-3 rounded-xl border border-border/50 bg-card/35 px-4 py-3 transition-colors hover:bg-card/60"
                    onClick={() => setSelectedId(record.id)}
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                      <FileText className="h-4.5 w-4.5 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">{record.title}</span>
                        {record.folderName && (
                          <Badge variant="outline" className="shrink-0 rounded-full border-border/60 text-[10px] text-muted-foreground">
                            {record.folderName}
                          </Badge>
                        )}
                        <Badge
                          variant="secondary"
                          className={`shrink-0 rounded-full text-[10px] ${record.cloudSyncStatus === 'synced' ? 'text-emerald-400' : record.cloudSyncStatus === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}
                        >
                          {record.cloudSyncStatus === 'synced' ? '↑ synced' : record.cloudSyncStatus === 'failed' ? '↑ failed' : '↑ pending'}
                        </Badge>
                      </div>
                      <div className="mt-0.5 flex items-center gap-3 text-[11px] text-muted-foreground">
                        <span>{fmtDate(record.createdAt)}</span>
                        <span>v{record.fsd.docInfo.version}</span>
                        <span>{reqCount(record.fsd)} requirements</span>
                        {record.fsd.docInfo.client && <span>{record.fsd.docInfo.client}</span>}
                      </div>
                    </div>
                    {/* Hover actions */}
                    <div className="absolute right-3 top-3 hidden items-center gap-1 group-hover:flex">
                      {/* Move to folder */}
                      <div className="relative">
                        <button
                          type="button"
                          title="Move to folder"
                          onClick={e => { e.stopPropagation(); setMovingId(movingId === record.id ? null : record.id) }}
                          className="rounded p-1 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                        >
                          <Folder className="h-3.5 w-3.5" />
                        </button>
                        {movingId === record.id && (
                          <div className="absolute right-0 top-6 z-20 min-w-36 rounded-xl border border-border/60 bg-popover p-1 shadow-lg" onClick={e => e.stopPropagation()}>
                            <button type="button" onClick={() => { moveFSDToFolder(record.id, null); setMovingId(null) }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted/30">
                              <X className="h-3 w-3" />Uncategorized
                            </button>
                            {folders.map(f => (
                              <button key={f} type="button" onClick={() => { moveFSDToFolder(record.id, f); setMovingId(null) }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted/30">
                                <Folder className="h-3 w-3" />{f}
                                {record.folderName === f && <Check className="ml-auto h-3 w-3 text-primary" />}
                              </button>
                            ))}
                            <div className="border-t border-border/40 mt-1 pt-1">
                              <NewFolderInline onCreated={name => { moveFSDToFolder(record.id, name); setMovingId(null) }} />
                            </div>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        title="Delete FSD"
                        onClick={e => { e.stopPropagation(); if (confirm(`Delete "${record.title}"?`)) { deleteFSD(record.id); if (selectedId === record.id) setSelectedId(null) } }}
                        className="rounded p-1 text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/40 group-hover:text-muted-foreground" />
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <FSDDetailPanel
            record={selectedRecord}
            onClose={() => setSelectedId(null)}
            onUpdated={patch => updateFSDRecord(selectedRecord.id, patch)}
          />
        </div>
      )}
    </div>
  )
}

// ── New folder inline input ────────────────────────────────────────────────────

function NewFolderInline({ onCreated }: { onCreated: (name: string) => void }) {
  const [value, setValue] = useState('')
  return (
    <div className="flex items-center gap-1 px-1">
      <input
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && value.trim()) { onCreated(value.trim()); setValue('') } }}
        placeholder="New folder..."
        className="flex-1 rounded border border-border/60 bg-background/60 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50"
      />
      <button type="button" onClick={() => { if (value.trim()) { onCreated(value.trim()); setValue('') } }} className="shrink-0 rounded p-0.5 text-primary hover:bg-primary/10"><Check className="h-3 w-3" /></button>
    </div>
  )
}
