import { useState, useRef, useEffect } from 'react'
import { streamGenerateFSD, type FSDDocument, type FSDRequirement } from '../utils/baAi'
import { exportFSDToPDF, exportFSDToDOCX } from '../utils/fsdExport'
import { useBAStore } from '../store/baStore'
import { useMOMStore } from '../store/momStore'
import { useFSDArchiveStore } from '../store/fsdArchiveStore'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  AlertCircle,
  Archive,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Edit2,
  FileText,
  Plus,
  Save,
  Wand2,
  X,
  FileSearch,
  ListChecks,
} from 'lucide-react'

type SectionId =
  | 'doc_control'
  | 'background'
  | 'scope'
  | 'assumptions'
  | 'stakeholders'
  | 'architecture'
  | 'functional'
  | 'business_rules'
  | 'non_functional'
  | 'integration'
  | 'open_items'
  | 'sign_off'

const ALL_SECTIONS: SectionId[] = [
  'doc_control',
  'background',
  'scope',
  'assumptions',
  'stakeholders',
  'architecture',
  'functional',
  'business_rules',
  'non_functional',
  'integration',
  'open_items',
  'sign_off',
]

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

interface FSDSectionProps {
  id: SectionId
  title: string
  count?: number
  openSections: Set<SectionId>
  onToggle: (id: SectionId) => void
  children: React.ReactNode
}

function FSDSection({ id, title, count, openSections, onToggle, children }: FSDSectionProps) {
  const open = openSections.has(id)
  return (
    <div className="overflow-hidden rounded-2xl border border-border/50 bg-card/35">
      <button
        className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-muted/30"
        onClick={() => onToggle(id)}
        type="button"
      >
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {title}
        </span>
        <div className="flex items-center gap-2">
          {count != null && (
            <Badge variant="secondary" className="rounded-full">
              {count}
            </Badge>
          )}
          {open ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </button>
      {open && <div className="px-4 pb-4 pt-0">{children}</div>}
    </div>
  )
}

// ── Editable primitives ────────────────────────────────────────────────────────

interface EFieldProps {
  value: string
  onChange: (v: string) => void
  isEditing: boolean
  placeholder?: string
  className?: string
}

function EField({ value, onChange, isEditing, placeholder, className = '' }: EFieldProps) {
  if (!isEditing) return <span className={`text-xs text-foreground/90 ${className}`}>{value || <span className="italic text-muted-foreground/40">—</span>}</span>
  return (
    <input
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      className={`w-full rounded border border-border/60 bg-background/50 px-2 py-0.5 text-xs text-foreground outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 ${className}`}
    />
  )
}

interface ETextProps {
  value: string
  onChange: (v: string) => void
  isEditing: boolean
  placeholder?: string
  className?: string
}

function EText({ value, onChange, isEditing, placeholder, className = '' }: ETextProps) {
  if (!isEditing) return <p className={`text-xs leading-relaxed text-foreground/80 ${className}`}>{value || <span className="italic text-muted-foreground/40">—</span>}</p>
  return (
    <textarea
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      rows={3}
      className={`w-full resize-y rounded border border-border/60 bg-background/50 px-2 py-1.5 text-xs leading-relaxed text-foreground outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 ${className}`}
    />
  )
}

interface EListProps {
  items: string[]
  onChange: (items: string[]) => void
  isEditing: boolean
  bulletClass?: string
  bullet?: React.ReactNode
  placeholder?: string
}

function EList({ items, onChange, isEditing, bullet, placeholder }: EListProps) {
  if (!isEditing) {
    if (items.length === 0) return <p className="text-xs italic text-muted-foreground/60">None specified.</p>
    return (
      <ul className="space-y-1">
        {items.map((item, i) => (
          <li key={i} className="flex gap-2 text-xs text-foreground/80">
            {bullet ?? <span className="mt-0.5 text-muted-foreground/50">•</span>}
            {item}
          </li>
        ))}
      </ul>
    )
  }
  return (
    <div className="space-y-1">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-1">
          <input
            value={item}
            onChange={e => { const next = [...items]; next[i] = e.target.value; onChange(next) }}
            placeholder={placeholder ?? 'Enter item...'}
            className="flex-1 rounded border border-border/60 bg-background/50 px-2 py-0.5 text-xs text-foreground outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
          />
          <button
            type="button"
            onClick={() => onChange(items.filter((_, j) => j !== i))}
            className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-destructive"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...items, ''])}
        className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors"
      >
        <Plus className="h-3 w-3" />
        Add item
      </button>
    </div>
  )
}

// ── Requirements table ─────────────────────────────────────────────────────────

interface ReqTableProps {
  reqs: FSDRequirement[]
  onChange?: (reqs: FSDRequirement[]) => void
  isEditing: boolean
}

function ReqTable({ reqs, onChange, isEditing }: ReqTableProps) {
  if (reqs.length === 0 && !isEditing) {
    return <p className="text-xs text-muted-foreground italic">No requirements in this section.</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border/50">
            <th className="w-20 pb-2 pr-3 text-left font-semibold text-muted-foreground">ID</th>
            <th className="w-1/3 pb-2 pr-3 text-left font-semibold text-muted-foreground">Description</th>
            <th className="pb-2 pr-3 text-left font-semibold text-muted-foreground">Acceptance Criteria</th>
            <th className="w-20 pb-2 text-left font-semibold text-muted-foreground">Priority</th>
          </tr>
        </thead>
        <tbody>
          {reqs.map((req, idx) => (
            <tr key={req.id} className={idx % 2 === 0 ? 'bg-muted/10' : ''}>
              <td className="w-20 py-2 pr-3 align-top">
                {isEditing ? (
                  <input
                    value={req.id}
                    onChange={e => { if (!onChange) return; const next = [...reqs]; next[idx] = { ...req, id: e.target.value }; onChange(next) }}
                    className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 font-mono text-[11px] text-foreground outline-none focus:border-primary/50"
                  />
                ) : (
                  <span className="font-mono text-muted-foreground">{req.id}</span>
                )}
              </td>
              <td className="w-1/3 py-2 pr-3 align-top">
                {isEditing ? (
                  <textarea
                    value={req.description}
                    onChange={e => { if (!onChange) return; const next = [...reqs]; next[idx] = { ...req, description: e.target.value }; onChange(next) }}
                    rows={2}
                    className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50"
                  />
                ) : (
                  <span className="text-foreground/90">{req.description}</span>
                )}
              </td>
              <td className="py-2 pr-3 align-top">
                {isEditing ? (
                  <textarea
                    value={req.acceptanceCriteria.join('\n')}
                    onChange={e => { if (!onChange) return; const next = [...reqs]; next[idx] = { ...req, acceptanceCriteria: e.target.value.split('\n').filter(Boolean) }; onChange(next) }}
                    rows={2}
                    placeholder="One criterion per line"
                    className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50"
                  />
                ) : req.acceptanceCriteria.length > 0 ? (
                  <ul className="space-y-0.5">
                    {req.acceptanceCriteria.map((ac, i) => (
                      <li key={i} className="flex gap-1.5 text-muted-foreground">
                        <span className="mt-0.5 shrink-0 text-muted-foreground/60">•</span>
                        <span>{ac}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="italic text-muted-foreground/60">—</span>
                )}
              </td>
              <td className="w-20 py-2 align-top">
                {isEditing ? (
                  <select
                    value={req.priority}
                    onChange={e => { if (!onChange) return; const next = [...reqs]; next[idx] = { ...req, priority: e.target.value as FSDRequirement['priority'] }; onChange(next) }}
                    className="w-full rounded border border-border/60 bg-background/50 px-1 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50"
                  >
                    <option>High</option>
                    <option>Medium</option>
                    <option>Low</option>
                  </select>
                ) : (
                  <PriorityBadge priority={req.priority} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {isEditing && onChange && (
        <button
          type="button"
          onClick={() => onChange([...reqs, { id: `REQ-${reqs.length + 1}`, description: '', acceptanceCriteria: [], priority: 'Medium' }])}
          className="mt-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors"
        >
          <Plus className="h-3 w-3" />
          Add requirement
        </button>
      )}
    </div>
  )
}

// ── Deep clone helper ──────────────────────────────────────────────────────────

function cloneFsd(fsd: FSDDocument): FSDDocument {
  return JSON.parse(JSON.stringify(fsd))
}

interface GenOptions {
  useTranscript: boolean
  useReqs: boolean
  extraContext: string
}

// ── Main component ────────────────────────────────────────────────────────────

export function FSDView() {
  const transcriptText = useMOMStore(s => s.transcriptText)
  const acceptedRequirements = useBAStore(s => s.acceptedRequirements)

  const addFSDToArchive = useFSDArchiveStore(s => s.addFSD)

  const [fsd, setFsd] = useState<FSDDocument | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [logLines, setLogLines] = useState<Array<{ type: 'cmd' | 'ok' | 'info' | 'bar'; text: string }>>([])
  const [error, setError] = useState('')
  const [openSections, setOpenSections] = useState<Set<SectionId>>(new Set(ALL_SECTIONS))
  const [savedToArchive, setSavedToArchive] = useState(false)

  // Pre-generation dialog
  const hasTranscript = transcriptText.trim().length > 0
  const [showGenDialog, setShowGenDialog] = useState(false)
  const [genOpts, setGenOpts] = useState<GenOptions>({ useTranscript: true, useReqs: true, extraContext: '' })

  const logEndRef = useRef<HTMLDivElement>(null)

  // Edit mode
  const [isEditing, setIsEditing] = useState(false)
  const [editFsd, setEditFsd] = useState<FSDDocument | null>(null)

  const generatingRef = useRef(false)

  const wordCount = transcriptText.trim() ? transcriptText.trim().split(/\s+/).length : 0

  // Auto-scroll terminal log
  useEffect(() => {
    if (isGenerating) logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [logLines, isGenerating])

  const display = isEditing && editFsd ? editFsd : fsd

  // Edit helpers
  const ef = <K extends keyof FSDDocument>(key: K, value: FSDDocument[K]) =>
    setEditFsd(prev => prev ? { ...prev, [key]: value } : prev)

  const efDocInfo = (patch: Partial<FSDDocument['docInfo']>) =>
    setEditFsd(prev => prev ? { ...prev, docInfo: { ...prev.docInfo, ...patch } } : prev)

  const efScope = (patch: Partial<FSDDocument['scope']>) =>
    setEditFsd(prev => prev ? { ...prev, scope: { ...prev.scope, ...patch } } : prev)

  const handleEditStart = () => {
    if (!fsd) return
    setEditFsd(cloneFsd(fsd))
    setIsEditing(true)
  }

  const handleEditSave = () => {
    if (editFsd) setFsd(editFsd)
    setIsEditing(false)
    setEditFsd(null)
  }

  const handleEditCancel = () => {
    setIsEditing(false)
    setEditFsd(null)
  }

  const handleToggle = (id: SectionId) => {
    setOpenSections(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleGenerate = async (opts: GenOptions) => {
    if (generatingRef.current) return
    generatingRef.current = true
    setShowGenDialog(false)
    setIsGenerating(true)
    setError('')
    setLogLines([])

    const pushLog = (type: 'cmd' | 'ok' | 'info' | 'bar', text: string) =>
      setLogLines(prev => [...prev, { type, text }])

    try {
      const rawTranscript = useMOMStore.getState().transcriptText
      const { context, acceptedRequirements: allReqs } = useBAStore.getState()
      if (!context) throw new Error('No BA context. Set up a Requirement Gathering session first.')

      const reqs = opts.useReqs ? allReqs : []
      const transcript = opts.useTranscript
        ? (opts.extraContext.trim() ? `Additional focus areas:\n${opts.extraContext.trim()}\n\n---\n\n${rawTranscript}` : rawTranscript)
        : (opts.extraContext.trim() ? `Additional focus areas:\n${opts.extraContext.trim()}` : '')

      const wc = rawTranscript.trim() ? rawTranscript.trim().split(/\s+/).length : 0

      pushLog('cmd', 'Initializing FSD generator...')
      pushLog('info', `${reqs.length} accepted requirement${reqs.length !== 1 ? 's' : ''} loaded`)
      if (opts.useTranscript) pushLog('info', `${wc.toLocaleString()} transcript words`)
      if (opts.extraContext.trim()) pushLog('info', 'Extra focus context included')
      if (context.projectName) pushLog('info', `Project: ${context.projectName}${context.clientName ? ` / ${context.clientName}` : ''}`)

      if (reqs.length > 0) {
        pushLog('cmd', 'Loading accepted requirements...')
        reqs.slice(0, 8).forEach(r => {
          const label = r.text.length > 58 ? r.text.slice(0, 58) + '…' : r.text
          pushLog('ok', `${r.type}: ${label}`)
        })
        if (reqs.length > 8) pushLog('info', `  ... and ${reqs.length - 8} more`)
      }

      pushLog('cmd', 'Connecting to AI...')

      const result = await streamGenerateFSD(
        transcript,
        context,
        reqs,
        msg => {
          if (msg.startsWith('Generating FSD...')) {
            const chunks = parseInt(msg.match(/\((\d+) chunks\)/)?.[1] ?? '0')
            const fill = Math.min(16, Math.round((chunks / 60) * 16))
            const bar = '█'.repeat(fill) + '░'.repeat(16 - fill)
            const pct = Math.min(99, Math.round((chunks / 60) * 100))
            setLogLines(prev => {
              const last = prev[prev.length - 1]
              const barLine = { type: 'bar' as const, text: `[${bar}] ${pct}%  (${chunks} chunks)` }
              if (last?.type === 'bar') return [...prev.slice(0, -1), barLine]
              return [...prev, { type: 'cmd', text: 'Generating FSD...' }, barLine]
            })
          } else {
            pushLog('cmd', msg)
          }
        },
      )

      // Success lines
      setLogLines(prev => {
        const withoutLastBar = prev[prev.length - 1]?.type === 'bar' ? prev.slice(0, -1) : prev
        return [
          ...withoutLastBar,
          { type: 'bar', text: '[████████████████] 100%' },
          { type: 'ok', text: 'FSD structure complete' },
          ...(result.functionalRequirements.length > 0 ? [{ type: 'ok' as const, text: `${result.functionalRequirements.length} functional requirements extracted` }] : []),
          ...(result.businessRules.length > 0 ? [{ type: 'ok' as const, text: `${result.businessRules.length} business rules captured` }] : []),
          ...(result.stakeholders.length > 0 ? [{ type: 'ok' as const, text: `${result.stakeholders.length} stakeholders identified` }] : []),
          ...(result.solutionArchitecture.length > 0 ? [{ type: 'ok' as const, text: `${result.solutionArchitecture.length} architecture capabilities mapped` }] : []),
          { type: 'ok', text: 'Export ready ✓' },
        ]
      })

      setFsd(result)
      setOpenSections(new Set(ALL_SECTIONS))

      // Let user read success state briefly before switching to preview
      await new Promise(r => setTimeout(r, 1400))

    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsGenerating(false)
      generatingRef.current = false
    }
  }

  const handleExportPDF = async () => {
    if (!fsd) return
    try { await exportFSDToPDF(fsd) }
    catch (err) { setError(String(err)) }
  }

  const handleExportDOCX = async () => {
    if (!fsd) return
    try { await exportFSDToDOCX(fsd) }
    catch (err) { setError(String(err)) }
  }

  const handleSaveToArchive = () => {
    if (!fsd) return
    addFSDToArchive(fsd)
    setSavedToArchive(true)
    setTimeout(() => setSavedToArchive(false), 2500)
  }

  // ── Pre-generation dialog ─────────────────────────────────────────────────────

  const GenDialog = showGenDialog ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-border/60 bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/40 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Generate FSD</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Choose what to include in generation</p>
          </div>
          <button type="button" onClick={() => setShowGenDialog(false)} className="rounded-lg p-1 text-muted-foreground hover:bg-muted/40 hover:text-foreground transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Options */}
        <div className="space-y-3 px-5 py-4">
          {/* Transcript toggle */}
          <button
            type="button"
            onClick={() => setGenOpts(o => ({ ...o, useTranscript: !o.useTranscript }))}
            className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
              genOpts.useTranscript
                ? 'border-primary/40 bg-primary/8'
                : 'border-border/40 bg-muted/10 opacity-60'
            }`}
          >
            <div className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${genOpts.useTranscript ? 'border-primary bg-primary' : 'border-border/60'}`}>
              {genOpts.useTranscript && <Check className="h-2.5 w-2.5 text-primary-foreground" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <FileSearch className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                <span className="text-xs font-medium text-foreground">Include transcript</span>
                {!hasTranscript && (
                  <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-400">none loaded</span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {hasTranscript ? `${wordCount.toLocaleString()} words from current session` : 'No transcript in current session'}
              </p>
            </div>
          </button>

          {/* Accepted reqs toggle */}
          <button
            type="button"
            onClick={() => setGenOpts(o => ({ ...o, useReqs: !o.useReqs }))}
            className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
              genOpts.useReqs
                ? 'border-primary/40 bg-primary/8'
                : 'border-border/40 bg-muted/10 opacity-60'
            }`}
          >
            <div className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${genOpts.useReqs ? 'border-primary bg-primary' : 'border-border/60'}`}>
              {genOpts.useReqs && <Check className="h-2.5 w-2.5 text-primary-foreground" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ListChecks className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                <span className="text-xs font-medium text-foreground">Include accepted requirements</span>
                {acceptedRequirements.length === 0 && (
                  <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-400">none</span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {acceptedRequirements.length > 0 ? `${acceptedRequirements.length} requirement${acceptedRequirements.length !== 1 ? 's' : ''} from BA session` : 'No requirements accepted yet'}
              </p>
            </div>
          </button>

          {/* Extra context */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Additional focus / context <span className="normal-case font-normal text-muted-foreground/60">(optional)</span>
            </label>
            <textarea
              value={genOpts.extraContext}
              onChange={e => setGenOpts(o => ({ ...o, extraContext: e.target.value }))}
              rows={3}
              placeholder="e.g. Focus on payment failure handling and lead scoring logic..."
              className="w-full resize-none rounded-xl border border-border/60 bg-background/50 px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/50 outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border/40 px-5 py-3.5">
          <button type="button" onClick={() => setShowGenDialog(false)} className="rounded-lg px-3.5 py-1.5 text-xs text-muted-foreground hover:bg-muted/40 hover:text-foreground transition-colors">
            Cancel
          </button>
          <Button
            size="sm"
            className="gap-2"
            onClick={() => handleGenerate(genOpts)}
            disabled={!genOpts.useTranscript && !genOpts.useReqs && !genOpts.extraContext.trim()}
          >
            <Wand2 className="h-3.5 w-3.5" />
            Generate
          </Button>
        </div>
      </div>
    </div>
  ) : null

  // ── Generating state — terminal animation ────────────────────────────────────

  if (isGenerating) {
    const hasSuccess = logLines.some(l => l.text === 'Export ready ✓')
    return (
      <>
      {GenDialog}
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-2xl">
          {/* Terminal window */}
          <div className="overflow-hidden rounded-xl border border-zinc-700/60 bg-zinc-950 shadow-2xl ring-1 ring-black/40">
            {/* Title bar */}
            <div className="flex items-center gap-2 border-b border-zinc-800/80 bg-zinc-900 px-4 py-2.5">
              <span className="h-3 w-3 rounded-full bg-red-500/70" />
              <span className="h-3 w-3 rounded-full bg-amber-500/70" />
              <span className="h-3 w-3 rounded-full bg-emerald-500/70" />
              <span className="ml-3 text-xs font-medium text-zinc-400">fsd-generator</span>
              {hasSuccess && (
                <span className="ml-auto rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                  done
                </span>
              )}
            </div>
            {/* Log area */}
            <div className="h-72 overflow-y-auto p-4">
              {logLines.map((line, i) => (
                <div
                  key={i}
                  className={`font-mono text-[12px] leading-6 ${
                    line.type === 'ok'
                      ? 'text-emerald-400'
                      : line.type === 'bar'
                        ? 'pl-4 text-violet-300'
                        : line.type === 'info'
                          ? 'pl-4 text-zinc-500'
                          : 'text-cyan-400'
                  }`}
                >
                  {line.type === 'cmd' && <span className="text-zinc-600">› </span>}
                  {line.type === 'ok' && <span className="text-emerald-600">  ✓ </span>}
                  {line.type === 'info' && <span className="text-zinc-700">  ▸ </span>}
                  {line.text}
                </div>
              ))}
              {/* Blinking cursor */}
              {!hasSuccess && (
                <div className="mt-1 font-mono text-[12px] text-cyan-400">
                  <span className="text-zinc-600">› </span>
                  <span className="animate-pulse">▋</span>
                </div>
              )}
              <div ref={logEndRef} />
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-zinc-500">
            {hasSuccess ? 'Loading preview...' : 'This may take 15–30 seconds depending on transcript size'}
          </p>
        </div>
      </div>
      </>
    )
  }

  // ── Empty state ─────────────────────────────────────────────────────────────

  if (!fsd) {
    return (
      <>
      {GenDialog}
      <div className="flex flex-1 flex-col items-center justify-center py-16">
        <div className="flex w-full max-w-md flex-col items-center gap-6 rounded-2xl border border-border/50 bg-card/40 px-8 py-10">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            <BookOpen className="h-7 w-7 text-primary" />
          </div>
          <div className="space-y-1.5 text-center">
            <h2 className="text-base font-semibold text-foreground">Generate FSD</h2>
            <p className="text-sm text-muted-foreground">
              Functional Specification Document generated from session transcript + BA-accepted requirements.
            </p>
          </div>
          <div className="flex w-full gap-3">
            <div className="flex flex-1 flex-col items-center rounded-xl border border-border/40 bg-muted/20 py-3">
              <span className="text-lg font-semibold tabular-nums text-foreground">{acceptedRequirements.length}</span>
              <span className="text-[11px] text-muted-foreground">accepted reqs</span>
            </div>
            <div className="flex flex-1 flex-col items-center rounded-xl border border-border/40 bg-muted/20 py-3">
              <span className="text-lg font-semibold tabular-nums text-foreground">{wordCount.toLocaleString()}</span>
              <span className="text-[11px] text-muted-foreground">transcript words</span>
            </div>
          </div>
          {acceptedRequirements.length === 0 && (
            <div className="flex w-full items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p className="text-xs text-amber-300/90">
                No requirements accepted in BA panel yet. Generate anyway to extract from transcript.
              </p>
            </div>
          )}
          <Button className="w-full gap-2" onClick={() => { setGenOpts(o => ({ ...o, useTranscript: hasTranscript })); setShowGenDialog(true) }}>
            <Wand2 className="h-4 w-4" />
            Generate FSD
          </Button>
          {error && (
            <div className="flex w-full items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="text-xs text-destructive/90">{error}</p>
            </div>
          )}
        </div>
      </div>
      </>
    )
  }

  // ── FSD display ─────────────────────────────────────────────────────────────

  if (!display) return null

  const statusVariant =
    display.docInfo.status.toLowerCase() === 'draft'
      ? 'secondary'
      : display.docInfo.status.toLowerCase() === 'final'
        ? 'default'
        : 'outline'

  return (
    <>
    {GenDialog}
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/50 bg-card/40 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <FileText className="h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <span className="block truncate text-sm font-semibold text-foreground">
              {display.docInfo.title}
            </span>
            {(display.docInfo.client || display.docInfo.preparedFor) && (
              <span className="block truncate text-[11px] text-muted-foreground">
                {[display.docInfo.client, display.docInfo.preparedFor].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
          <Badge variant="secondary" className="shrink-0 rounded-full text-[11px]">
            v{display.docInfo.version}
          </Badge>
          <Badge variant={statusVariant} className="shrink-0 rounded-full text-[11px]">
            {display.docInfo.status}
          </Badge>
          {isEditing && (
            <Badge variant="outline" className="shrink-0 rounded-full border-amber-500/50 text-[11px] text-amber-400">
              Editing
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              <Button size="sm" className="gap-1.5 text-xs" onClick={handleEditSave}>
                <Save className="h-3.5 w-3.5" />
                Save
              </Button>
              <Button size="sm" variant="ghost" className="gap-1.5 text-xs" onClick={handleEditCancel}>
                <X className="h-3.5 w-3.5" />
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={handleEditStart}>
                <Edit2 className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => { setGenOpts(o => ({ ...o, useTranscript: hasTranscript })); setShowGenDialog(true) }}>
                <Wand2 className="h-3.5 w-3.5" />
                Regenerate
              </Button>
              <Button
                size="sm"
                variant={savedToArchive ? 'secondary' : 'ghost'}
                className="gap-1.5 text-xs"
                onClick={handleSaveToArchive}
                disabled={savedToArchive}
              >
                {savedToArchive ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Archive className="h-3.5 w-3.5" />}
                {savedToArchive ? 'Saved' : 'Save to Archive'}
              </Button>
              <Button size="sm" className="gap-1.5 text-xs" onClick={handleExportPDF}>
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </Button>
              <Button size="sm" variant="secondary" className="gap-1.5 text-xs" onClick={handleExportDOCX}>
                <FileText className="h-3.5 w-3.5" />
                Export DOCX
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="flex shrink-0 items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <p className="text-xs text-destructive/90">{error}</p>
        </div>
      )}

      {/* Sections */}
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-2 pb-6">

          {/* 1. Document Control */}
          <FSDSection id="doc_control" title="Document Control" openSections={openSections} onToggle={handleToggle}>
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 gap-x-8 gap-y-2 md:grid-cols-2">
                {(
                  [
                    ['Title', 'title'],
                    ['Client', 'client'],
                    ['Prepared For', 'preparedFor'],
                    ['Version', 'version'],
                    ['Date', 'date'],
                    ['Prepared By', 'preparedBy'],
                    ['Status', 'status'],
                  ] as [string, keyof FSDDocument['docInfo']][]
                ).map(([label, key]) => (
                  <div key={key} className="flex gap-2 text-xs">
                    <span className="w-28 shrink-0 font-medium text-muted-foreground">{label}</span>
                    <EField
                      value={display.docInfo[key]}
                      onChange={v => efDocInfo({ [key]: v })}
                      isEditing={isEditing}
                      placeholder={label}
                      className="flex-1"
                    />
                  </div>
                ))}
              </div>

              {(display.documentHistory.length > 0 || isEditing) && (
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Document History</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border/50">
                          <th className="w-24 pb-2 pr-3 text-left font-semibold text-muted-foreground">Date</th>
                          <th className="w-16 pb-2 pr-3 text-left font-semibold text-muted-foreground">Version</th>
                          <th className="pb-2 pr-3 text-left font-semibold text-muted-foreground">Description</th>
                          <th className="w-28 pb-2 text-left font-semibold text-muted-foreground">Prepared By</th>
                        </tr>
                      </thead>
                      <tbody>
                        {display.documentHistory.map((h, i) => (
                          <tr key={i} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
                            <td className="w-24 py-2 pr-3 align-top">
                              {isEditing ? (
                                <input value={h.date} onChange={e => { if (!editFsd) return; const next = [...editFsd.documentHistory]; next[i] = { ...h, date: e.target.value }; ef('documentHistory', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" />
                              ) : <span className="text-muted-foreground">{h.date}</span>}
                            </td>
                            <td className="w-16 py-2 pr-3 align-top">
                              {isEditing ? (
                                <input value={h.version} onChange={e => { if (!editFsd) return; const next = [...editFsd.documentHistory]; next[i] = { ...h, version: e.target.value }; ef('documentHistory', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 font-mono text-[11px] text-foreground outline-none focus:border-primary/50" />
                              ) : <span className="font-mono text-muted-foreground">{h.version}</span>}
                            </td>
                            <td className="py-2 pr-3 align-top">
                              {isEditing ? (
                                <input value={h.description} onChange={e => { if (!editFsd) return; const next = [...editFsd.documentHistory]; next[i] = { ...h, description: e.target.value }; ef('documentHistory', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" />
                              ) : <span className="text-foreground/90">{h.description}</span>}
                            </td>
                            <td className="w-28 py-2 align-top">
                              {isEditing ? (
                                <input value={h.preparedBy} onChange={e => { if (!editFsd) return; const next = [...editFsd.documentHistory]; next[i] = { ...h, preparedBy: e.target.value }; ef('documentHistory', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" />
                              ) : <span className="text-muted-foreground">{h.preparedBy}</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {isEditing && (
                      <button type="button" onClick={() => ef('documentHistory', [...display.documentHistory, { date: '', version: '', description: '', preparedBy: '' }])} className="mt-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors">
                        <Plus className="h-3 w-3" /> Add row
                      </button>
                    )}
                  </div>
                </div>
              )}

              {(display.reviewApprovals.length > 0 || isEditing) && (
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Review & Approvals</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border/50">
                          <th className="w-28 pb-2 pr-3 text-left font-semibold text-muted-foreground">Name</th>
                          <th className="w-28 pb-2 pr-3 text-left font-semibold text-muted-foreground">Role</th>
                          <th className="pb-2 pr-3 text-left font-semibold text-muted-foreground">Review Focus</th>
                          <th className="w-28 pb-2 text-left font-semibold text-muted-foreground">Status / Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {display.reviewApprovals.map((ra, i) => (
                          <tr key={i} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
                            <td className="w-28 py-2 pr-3 align-top">
                              {isEditing ? <input value={ra.name} onChange={e => { if (!editFsd) return; const next = [...editFsd.reviewApprovals]; next[i] = { ...ra, name: e.target.value }; ef('reviewApprovals', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="font-medium text-foreground/90">{ra.name}</span>}
                            </td>
                            <td className="w-28 py-2 pr-3 align-top">
                              {isEditing ? <input value={ra.role} onChange={e => { if (!editFsd) return; const next = [...editFsd.reviewApprovals]; next[i] = { ...ra, role: e.target.value }; ef('reviewApprovals', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-muted-foreground">{ra.role}</span>}
                            </td>
                            <td className="py-2 pr-3 align-top">
                              {isEditing ? <input value={ra.reviewFocus} onChange={e => { if (!editFsd) return; const next = [...editFsd.reviewApprovals]; next[i] = { ...ra, reviewFocus: e.target.value }; ef('reviewApprovals', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-foreground/80">{ra.reviewFocus}</span>}
                            </td>
                            <td className="w-28 py-2 align-top">
                              {isEditing ? <input value={ra.statusDate} onChange={e => { if (!editFsd) return; const next = [...editFsd.reviewApprovals]; next[i] = { ...ra, statusDate: e.target.value }; ef('reviewApprovals', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : ra.statusDate ? <span className="text-foreground/90">{ra.statusDate}</span> : <span className="italic text-muted-foreground/50">Pending</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {isEditing && (
                      <button type="button" onClick={() => ef('reviewApprovals', [...display.reviewApprovals, { name: '', role: '', reviewFocus: '', statusDate: '' }])} className="mt-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors">
                        <Plus className="h-3 w-3" /> Add row
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </FSDSection>

          {/* 2. Introduction */}
          <FSDSection id="background" title="Introduction" openSections={openSections} onToggle={handleToggle}>
            <div className="space-y-4 pt-1">
              {(display.background || isEditing) && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Background</p>
                  <EText value={display.background} onChange={v => ef('background', v)} isEditing={isEditing} placeholder="Project background..." />
                </div>
              )}
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Objectives</p>
                <EList
                  items={display.objectives}
                  onChange={v => ef('objectives', v)}
                  isEditing={isEditing}
                  bullet={<Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/60" />}
                  placeholder="Objective..."
                />
              </div>
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Definition of Done</p>
                <EList
                  items={display.definitionOfDone}
                  onChange={v => ef('definitionOfDone', v)}
                  isEditing={isEditing}
                  bullet={<Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-500" />}
                  placeholder="Done criterion..."
                />
              </div>
            </div>
          </FSDSection>

          {/* 3. Scope */}
          <FSDSection id="scope" title="Scope" openSections={openSections} onToggle={handleToggle}>
            <div className="grid gap-4 pt-1 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">In Scope</p>
                <EList
                  items={display.scope.inScope}
                  onChange={v => efScope({ inScope: v })}
                  isEditing={isEditing}
                  bullet={<Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-500" />}
                  placeholder="In-scope item..."
                />
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Out of Scope</p>
                <EList
                  items={display.scope.outOfScope}
                  onChange={v => efScope({ outOfScope: v })}
                  isEditing={isEditing}
                  bullet={<span className="mt-0.5 h-3.5 w-3.5 shrink-0 text-center leading-none text-muted-foreground/60">×</span>}
                  placeholder="Out-of-scope item..."
                />
              </div>
            </div>
          </FSDSection>

          {/* 4. Assumptions & Design Principles */}
          <FSDSection id="assumptions" title="Assumptions & Design Principles" openSections={openSections} onToggle={handleToggle}>
            <div className="grid gap-4 pt-1 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Key Assumptions</p>
                <EList
                  items={display.assumptions}
                  onChange={v => ef('assumptions', v)}
                  isEditing={isEditing}
                  bullet={<span className="mt-0.5 h-3.5 w-3.5 shrink-0 text-center text-muted-foreground/60">→</span>}
                  placeholder="Assumption..."
                />
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Design Principles</p>
                <EList
                  items={display.designPrinciples}
                  onChange={v => ef('designPrinciples', v)}
                  isEditing={isEditing}
                  bullet={<span className="mt-0.5 h-3.5 w-3.5 shrink-0 text-center text-primary/60">★</span>}
                  placeholder="Design principle..."
                />
              </div>
            </div>
          </FSDSection>

          {/* 5. Stakeholders */}
          <FSDSection id="stakeholders" title="Stakeholders & Roles" count={display.stakeholders.length} openSections={openSections} onToggle={handleToggle}>
            {display.stakeholders.length > 0 || isEditing ? (
              <div className="overflow-x-auto pt-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border/50">
                      <th className="w-36 pb-2 pr-3 text-left font-semibold text-muted-foreground">Name / Role</th>
                      <th className="w-1/4 pb-2 pr-3 text-left font-semibold text-muted-foreground">Primary Goals</th>
                      <th className="w-1/4 pb-2 pr-3 text-left font-semibold text-muted-foreground">Key Permissions</th>
                      <th className="pb-2 text-left font-semibold text-muted-foreground">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {display.stakeholders.map((s, i) => (
                      <tr key={i} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
                        <td className="w-36 py-2 pr-3 align-top">
                          {isEditing ? (
                            <div className="space-y-1">
                              <input value={s.name} onChange={e => { if (!editFsd) return; const next = [...editFsd.stakeholders]; next[i] = { ...s, name: e.target.value }; ef('stakeholders', next) }} placeholder="Name" className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] font-medium text-foreground outline-none focus:border-primary/50" />
                              <input value={s.role} onChange={e => { if (!editFsd) return; const next = [...editFsd.stakeholders]; next[i] = { ...s, role: e.target.value }; ef('stakeholders', next) }} placeholder="Role" className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[10px] text-muted-foreground outline-none focus:border-primary/50" />
                            </div>
                          ) : (
                            <>
                              <span className="font-medium text-foreground/90">{s.name}</span>
                              {s.role && <span className="block text-[10px] text-muted-foreground">{s.role}</span>}
                            </>
                          )}
                        </td>
                        <td className="w-1/4 py-2 pr-3 align-top">
                          {isEditing ? <textarea value={s.primaryGoals} onChange={e => { if (!editFsd) return; const next = [...editFsd.stakeholders]; next[i] = { ...s, primaryGoals: e.target.value }; ef('stakeholders', next) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-foreground/80">{s.primaryGoals || '—'}</span>}
                        </td>
                        <td className="w-1/4 py-2 pr-3 align-top">
                          {isEditing ? <textarea value={s.keyPermissions} onChange={e => { if (!editFsd) return; const next = [...editFsd.stakeholders]; next[i] = { ...s, keyPermissions: e.target.value }; ef('stakeholders', next) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-muted-foreground">{s.keyPermissions || '—'}</span>}
                        </td>
                        <td className="py-2 align-top">
                          {isEditing ? <textarea value={s.notes} onChange={e => { if (!editFsd) return; const next = [...editFsd.stakeholders]; next[i] = { ...s, notes: e.target.value }; ef('stakeholders', next) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-muted-foreground">{s.notes || '—'}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {isEditing && (
                  <button type="button" onClick={() => ef('stakeholders', [...display.stakeholders, { name: '', role: '', primaryGoals: '', keyPermissions: '', notes: '' }])} className="mt-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors">
                    <Plus className="h-3 w-3" /> Add stakeholder
                  </button>
                )}
              </div>
            ) : (
              <p className="pt-1 text-xs italic text-muted-foreground/60">No stakeholders identified.</p>
            )}
          </FSDSection>

          {/* 6. Solution Architecture */}
          {(display.solutionArchitecture.length > 0 || isEditing) && (
            <FSDSection id="architecture" title="Solution Architecture" count={display.solutionArchitecture.length} openSections={openSections} onToggle={handleToggle}>
              <div className="overflow-x-auto pt-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border/50">
                      <th className="w-36 pb-2 pr-3 text-left font-semibold text-muted-foreground">Capability</th>
                      <th className="pb-2 pr-3 text-left font-semibold text-muted-foreground">Description</th>
                      <th className="w-36 pb-2 text-left font-semibold text-muted-foreground">Demo Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {display.solutionArchitecture.map((a, i) => (
                      <tr key={i} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
                        <td className="w-36 py-2 pr-3 align-top">
                          {isEditing ? <input value={a.capability} onChange={e => { if (!editFsd) return; const next = [...editFsd.solutionArchitecture]; next[i] = { ...a, capability: e.target.value }; ef('solutionArchitecture', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] font-medium text-foreground outline-none focus:border-primary/50" /> : <span className="font-medium text-foreground/90">{a.capability}</span>}
                        </td>
                        <td className="py-2 pr-3 align-top">
                          {isEditing ? <textarea value={a.description} onChange={e => { if (!editFsd) return; const next = [...editFsd.solutionArchitecture]; next[i] = { ...a, description: e.target.value }; ef('solutionArchitecture', next) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-foreground/80">{a.description}</span>}
                        </td>
                        <td className="w-36 py-2 align-top">
                          {isEditing ? <textarea value={a.demoNotes} onChange={e => { if (!editFsd) return; const next = [...editFsd.solutionArchitecture]; next[i] = { ...a, demoNotes: e.target.value }; ef('solutionArchitecture', next) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-muted-foreground">{a.demoNotes}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {isEditing && (
                  <button type="button" onClick={() => ef('solutionArchitecture', [...display.solutionArchitecture, { capability: '', description: '', demoNotes: '' }])} className="mt-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors">
                    <Plus className="h-3 w-3" /> Add row
                  </button>
                )}
              </div>
            </FSDSection>
          )}

          {/* 7. Functional Requirements */}
          <FSDSection id="functional" title="Functional Requirements" count={display.functionalRequirements.length} openSections={openSections} onToggle={handleToggle}>
            <div className="pt-1">
              <ReqTable
                reqs={display.functionalRequirements}
                onChange={isEditing ? v => ef('functionalRequirements', v) : undefined}
                isEditing={isEditing}
              />
            </div>
          </FSDSection>

          {/* 8. Business Rules */}
          <FSDSection id="business_rules" title="Business Rules" count={display.businessRules.length} openSections={openSections} onToggle={handleToggle}>
            <div className="pt-1">
              <ReqTable
                reqs={display.businessRules}
                onChange={isEditing ? v => ef('businessRules', v) : undefined}
                isEditing={isEditing}
              />
            </div>
          </FSDSection>

          {/* 9. Non-Functional Requirements */}
          <FSDSection id="non_functional" title="Non-Functional Requirements" count={display.nonFunctionalRequirements.length} openSections={openSections} onToggle={handleToggle}>
            <div className="pt-1">
              <ReqTable
                reqs={display.nonFunctionalRequirements}
                onChange={isEditing ? v => ef('nonFunctionalRequirements', v) : undefined}
                isEditing={isEditing}
              />
            </div>
          </FSDSection>

          {/* 10. Integration Requirements */}
          <FSDSection id="integration" title="Integration Requirements" count={display.integrationRequirements.length} openSections={openSections} onToggle={handleToggle}>
            <div className="pt-1">
              <ReqTable
                reqs={display.integrationRequirements}
                onChange={isEditing ? v => ef('integrationRequirements', v) : undefined}
                isEditing={isEditing}
              />
            </div>
          </FSDSection>

          {/* 11. Open Items */}
          <FSDSection id="open_items" title="Open Items" count={display.openItems.length} openSections={openSections} onToggle={handleToggle}>
            {display.openItems.length > 0 || isEditing ? (
              <div className="overflow-x-auto pt-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border/50">
                      <th className="w-16 pb-2 pr-3 text-left font-semibold text-muted-foreground">ID</th>
                      <th className="pb-2 pr-3 text-left font-semibold text-muted-foreground">Item</th>
                      <th className="w-28 pb-2 pr-3 text-left font-semibold text-muted-foreground">Raised By</th>
                      <th className="w-20 pb-2 text-left font-semibold text-muted-foreground">Priority</th>
                    </tr>
                  </thead>
                  <tbody>
                    {display.openItems.map((oi, i) => (
                      <tr key={oi.id} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
                        <td className="w-16 py-2 pr-3 align-top">
                          {isEditing ? <input value={oi.id} onChange={e => { if (!editFsd) return; const next = [...editFsd.openItems]; next[i] = { ...oi, id: e.target.value }; ef('openItems', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 font-mono text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="font-mono text-muted-foreground">{oi.id}</span>}
                        </td>
                        <td className="py-2 pr-3 align-top">
                          {isEditing ? <textarea value={oi.item} onChange={e => { if (!editFsd) return; const next = [...editFsd.openItems]; next[i] = { ...oi, item: e.target.value }; ef('openItems', next) }} rows={2} className="w-full resize-none rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-foreground/90">{oi.item}</span>}
                        </td>
                        <td className="w-28 py-2 pr-3 align-top">
                          {isEditing ? <input value={oi.raisedBy} onChange={e => { if (!editFsd) return; const next = [...editFsd.openItems]; next[i] = { ...oi, raisedBy: e.target.value }; ef('openItems', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : <span className="text-muted-foreground">{oi.raisedBy}</span>}
                        </td>
                        <td className="w-20 py-2 align-top">
                          {isEditing ? (
                            <select value={oi.priority} onChange={e => { if (!editFsd) return; const next = [...editFsd.openItems]; next[i] = { ...oi, priority: e.target.value as 'High' | 'Medium' | 'Low' }; ef('openItems', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50">
                              <option>High</option><option>Medium</option><option>Low</option>
                            </select>
                          ) : <PriorityBadge priority={oi.priority} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {isEditing && (
                  <button type="button" onClick={() => ef('openItems', [...display.openItems, { id: `OI-${display.openItems.length + 1}`, item: '', raisedBy: '', priority: 'Medium' }])} className="mt-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors">
                    <Plus className="h-3 w-3" /> Add item
                  </button>
                )}
              </div>
            ) : (
              <p className="pt-1 text-xs italic text-muted-foreground/60">No open items.</p>
            )}
          </FSDSection>

          {/* 12. Sign-off */}
          <FSDSection id="sign_off" title="Sign-off" openSections={openSections} onToggle={handleToggle}>
            {display.signOff.length > 0 || isEditing ? (
              <div className="overflow-x-auto pt-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border/50">
                      <th className="w-32 pb-2 pr-3 text-left font-semibold text-muted-foreground">Name</th>
                      <th className="w-32 pb-2 pr-3 text-left font-semibold text-muted-foreground">Role</th>
                      <th className="w-32 pb-2 pr-3 text-left font-semibold text-muted-foreground">Date</th>
                      <th className="pb-2 text-left font-semibold text-muted-foreground">Signature</th>
                    </tr>
                  </thead>
                  <tbody>
                    {display.signOff.map((so, i) => (
                      <tr key={i} className={i % 2 === 0 ? 'bg-muted/10' : ''}>
                        <td className="w-32 py-2 pr-3 align-top">
                          {isEditing ? <input value={so.name} onChange={e => { if (!editFsd) return; const next = [...editFsd.signOff]; next[i] = { ...so, name: e.target.value }; ef('signOff', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] font-medium text-foreground outline-none focus:border-primary/50" /> : <span className="font-medium text-foreground/90">{so.name}</span>}
                        </td>
                        <td className="w-32 py-2 pr-3 align-top">
                          {isEditing ? <input value={so.role} onChange={e => { if (!editFsd) return; const next = [...editFsd.signOff]; next[i] = { ...so, role: e.target.value }; ef('signOff', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-muted-foreground outline-none focus:border-primary/50" /> : <span className="text-muted-foreground">{so.role}</span>}
                        </td>
                        <td className="w-32 py-2 pr-3 align-top">
                          {isEditing ? <input value={so.date} onChange={e => { if (!editFsd) return; const next = [...editFsd.signOff]; next[i] = { ...so, date: e.target.value }; ef('signOff', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : so.date ? <span className="text-foreground/90">{so.date}</span> : <span className="italic text-muted-foreground/50">_____________________</span>}
                        </td>
                        <td className="py-2 align-top">
                          {isEditing ? <input value={so.signature} onChange={e => { if (!editFsd) return; const next = [...editFsd.signOff]; next[i] = { ...so, signature: e.target.value }; ef('signOff', next) }} className="w-full rounded border border-border/60 bg-background/50 px-1.5 py-0.5 text-[11px] text-foreground outline-none focus:border-primary/50" /> : so.signature ? <span className="text-foreground/90">{so.signature}</span> : <span className="italic text-muted-foreground/50">_____________________</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {isEditing && (
                  <button type="button" onClick={() => ef('signOff', [...display.signOff, { name: '', role: '', date: '', signature: '' }])} className="mt-2 flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-primary/70 hover:bg-primary/10 hover:text-primary transition-colors">
                    <Plus className="h-3 w-3" /> Add row
                  </button>
                )}
              </div>
            ) : (
              <p className="pt-1 text-xs italic text-muted-foreground/60">No sign-off entries.</p>
            )}
          </FSDSection>

        </div>
      </ScrollArea>
    </div>
    </>
  )
}
