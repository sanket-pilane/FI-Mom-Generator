import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useTranscriptStore } from '../store/transcriptStore'
import { Puzzle, NotebookPen, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react'

interface Props {
  open: boolean
  onOpenChange: (v: boolean) => void
}

export function NotesPanel({ open, onOpenChange }: Props) {
  const notes = useTranscriptStore(s => s.notes)
  const addNote = useTranscriptStore(s => s.addNote)
  const removeNote = useTranscriptStore(s => s.removeNote)
  const [draft, setDraft] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => textareaRef.current?.focus())
    }
  }, [open])

  const handleSave = () => {
    const trimmed = draft.trim()
    if (!trimmed) return
    addNote(trimmed, 'user')
    setDraft('')
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handleSave()
    }
  }

  if (!open) return null

  return (
    <>
      {/* Backdrop — click to close */}
      <div
        className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200 fixed inset-0 z-40 bg-black/30 backdrop-blur-sm"
        onClick={() => onOpenChange(false)}
        aria-hidden
      />

      <div className="glass-strong motion-safe:animate-slide-in-right fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-sm">
              <NotebookPen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold leading-tight">Meeting Notes</h2>
              <p className="text-[11px] leading-tight text-muted-foreground">
                {notes.length === 0 ? 'No notes yet' : `${notes.length} note${notes.length === 1 ? '' : 's'} captured`}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} title="Close (Esc)">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Composer */}
        <div className="border-b border-border/60 p-3">
          <div className="relative">
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type a quick note..."
              rows={3}
              className="w-full resize-none rounded-lg border border-input/70 bg-background/60 px-3 py-2 pr-3 text-sm shadow-sm backdrop-blur-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            />
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">
              <kbd className="rounded border border-border/70 bg-muted px-1 py-0.5 font-mono text-[10px]">Ctrl</kbd>
              {' + '}
              <kbd className="rounded border border-border/70 bg-muted px-1 py-0.5 font-mono text-[10px]">Enter</kbd>
              {' to save · '}
              <span>{draft.length} chars</span>
            </span>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={!draft.trim()}
              className="bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm transition-transform duration-150 hover:opacity-95 motion-safe:hover:scale-[1.02]"
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              Add Note
            </Button>
          </div>
        </div>

        {/* Notes list */}
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-2.5 p-3">
            {notes.length === 0 ? (
              <EmptyState />
            ) : (
              [...notes].reverse().map(note => (
                <NoteCard key={note.id} note={note} onDelete={() => removeNote(note.id)} />
              ))
            )}
          </div>
        </ScrollArea>
      </div>
    </>
  )
}

function NoteCard({
  note,
  onDelete,
}: {
  note: { id: string; text: string; timestamp: number; source: 'user' | 'extension' }
  onDelete: () => void
}) {
  const isExtension = note.source === 'extension'
  // Sticky-note style: amber accent for in-app, violet for extension
  const accent = isExtension
    ? 'border-l-violet-500 bg-violet-500/[0.04]'
    : 'border-l-amber-500 bg-amber-500/[0.04]'

  return (
    <div
      className={`group rounded-lg border border-border/70 border-l-[3px] ${accent} p-3 text-sm shadow-sm backdrop-blur-sm transition-all duration-200 hover:shadow-md motion-safe:hover:-translate-y-0.5`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {isExtension ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-violet-700 dark:text-violet-300">
              <Puzzle className="h-3 w-3" />
              Extension
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:text-amber-300">
              <Pencil className="h-3 w-3" />
              In-app
            </span>
          )}
          <span aria-hidden>·</span>
          <span title={new Date(note.timestamp).toLocaleString()}>
            {formatRelative(note.timestamp)}
          </span>
        </div>
        <button
          type="button"
          onClick={onDelete}
          className="rounded p-1 opacity-0 transition-opacity hover:bg-destructive/10 group-hover:opacity-100 focus-visible:opacity-100"
          title="Delete note"
          aria-label="Delete note"
        >
          <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
        </button>
      </div>
      <p className="whitespace-pre-wrap leading-relaxed text-foreground">{note.text}</p>
    </div>
  )
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-violet-600 dark:text-violet-300">
        <Sparkles className="h-5 w-5" />
      </div>
      <p className="text-sm font-medium text-foreground">No notes yet</p>
      <p className="mt-1 max-w-[260px] text-xs text-muted-foreground">
        Capture key moments as the meeting goes. Notes appear in the exported transcript and the generated MOM.
      </p>
    </div>
  )
}

function formatRelative(timestamp: number): string {
  const diff = Date.now() - timestamp
  const sec = Math.round(diff / 1000)
  if (sec < 60) return 'just now'
  const min = Math.round(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.round(min / 60)
  if (hr < 24) return `${hr}h ago`
  return new Date(timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
