import { useState } from 'react'
import { ClipboardList, Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSettingsStore } from '../store/settingsStore'
import { generatePreMeetingBrief } from '../utils/momAi'

export default function PreMeetingBriefPage() {
  const geminiApiKey = useSettingsStore(s => s.geminiApiKey)
  const [input, setInput] = useState('')
  const [brief, setBrief] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleGenerate = async () => {
    setLoading(true)
    setError('')
    try {
      setBrief(await generatePreMeetingBrief(input, geminiApiKey))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page-shell flex h-full min-h-0 flex-col">
      <div className="glass shrink-0 border-b border-border/50 px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400">
            <ClipboardList className="h-5 w-5" />
          </div>
          <div>
            <h1 className="panel-title text-2xl font-bold text-foreground/90">Pre-meeting Brief</h1>
            <p className="text-sm text-muted-foreground/80">Paste a previous MOM or agenda and generate a quick preparation brief.</p>
          </div>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-6 p-6 xl:grid-cols-2">
        <section className="premium-glass flex min-h-0 flex-col overflow-hidden shadow-soft">
          <div className="panel-title shrink-0 border-b border-border/40 px-5 py-4 font-semibold text-foreground/90">Previous MOM / Agenda</div>
          <textarea
            value={input}
            onChange={event => setInput(event.target.value)}
            placeholder="Paste previous MOM, action items, or agenda here..."
            className="min-h-0 flex-1 resize-none bg-transparent p-5 text-sm leading-relaxed outline-none"
          />
          <div className="shrink-0 border-t border-border/40 bg-card/50 p-4">
            <Button onClick={handleGenerate} disabled={!input.trim() || loading} className="w-full shadow-hover-lift">
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              Generate Brief
            </Button>
          </div>
        </section>

        <section className="premium-glass flex min-h-0 flex-col overflow-hidden shadow-soft">
          <div className="panel-title shrink-0 border-b border-border/40 px-5 py-4 font-semibold text-foreground/90">Brief</div>
          <div className="min-h-0 flex-1 overflow-auto p-5">
            {error && <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive shadow-sm">{error}</div>}
            {!brief && !error && <div className="flex h-full items-center justify-center text-sm text-muted-foreground/70">Your generated 1-page brief will appear here.</div>}
            {brief && <pre className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{brief}</pre>}
          </div>
        </section>
      </div>
    </div>
  )
}
