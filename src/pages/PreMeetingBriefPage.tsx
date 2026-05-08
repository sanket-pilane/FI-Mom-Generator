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
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="shrink-0 border-b border-border bg-card px-6 py-4">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-primary" />
          <h1 className="text-lg font-semibold">Pre-meeting Brief</h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Paste a previous MOM or agenda and generate a quick preparation brief.</p>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 p-6 xl:grid-cols-2">
        <section className="flex min-h-0 flex-col rounded-lg border border-border bg-card shadow-sm">
          <div className="shrink-0 border-b border-border px-4 py-3 font-semibold">Previous MOM / Agenda</div>
          <textarea
            value={input}
            onChange={event => setInput(event.target.value)}
            placeholder="Paste previous MOM, action items, or agenda here..."
            className="min-h-0 flex-1 resize-none bg-background p-4 text-sm leading-6 outline-none"
          />
          <div className="shrink-0 border-t border-border p-3">
            <Button onClick={handleGenerate} disabled={!input.trim() || loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Generate Brief
            </Button>
          </div>
        </section>

        <section className="flex min-h-0 flex-col rounded-lg border border-border bg-card shadow-sm">
          <div className="shrink-0 border-b border-border px-4 py-3 font-semibold">Brief</div>
          <div className="min-h-0 flex-1 overflow-auto p-4">
            {error && <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
            {!brief && !error && <div className="text-sm text-muted-foreground">Your generated 1-page brief will appear here.</div>}
            {brief && <pre className="whitespace-pre-wrap text-sm leading-6">{brief}</pre>}
          </div>
        </section>
      </div>
    </div>
  )
}
