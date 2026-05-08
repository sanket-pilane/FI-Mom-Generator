import { useEffect, useRef, useState } from 'react'
import { Bot, Loader2, Send, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { useSettingsStore } from '../store/settingsStore'
import { useTranscriptStore } from '../store/transcriptStore'
import { askMeetingAi, generateMeetingSummary, type MeetingSummary } from '../utils/meetingAi'

interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
}

const examples = [
  'What decisions were made?',
  'Who mentioned Zoho?',
  "Summarize Rahul's points",
  'What deadlines were discussed?',
]

interface Props {
  summaryRequestId: number
}

export function MeetingAiPanel({ summaryRequestId }: Props) {
  const segments = useTranscriptStore(s => s.segments)
  const isRecording = useTranscriptStore(s => s.isRecording)
  const meetingAttendees = useTranscriptStore(s => s.meetingAttendees)
  const meetingDomainTerms = useTranscriptStore(s => s.meetingDomainTerms)
  const meetingDomainContext = useTranscriptStore(s => s.meetingDomainContext)
  const geminiApiKey = useSettingsStore(s => s.geminiApiKey)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [summary, setSummary] = useState<MeetingSummary | null>(null)
  const [loadingSummary, setLoadingSummary] = useState(false)
  const [loadingChat, setLoadingChat] = useState(false)
  const [liveEnabled, setLiveEnabled] = useState(true)
  const lastLiveSegmentCountRef = useRef(0)
  const lastLiveAtRef = useRef(0)

  const handleGenerateSummary = async () => {
    setLoadingSummary(true)
    try {
      const nextSummary = await generateMeetingSummary(segments, geminiApiKey, {
        attendees: meetingAttendees,
        domainTerms: meetingDomainTerms,
        domainContext: meetingDomainContext,
      })
      setSummary(nextSummary)
      setMessages(current => [
        ...current,
        { role: 'assistant', text: formatSummaryForChat(nextSummary) }
      ])
    } finally {
      setLoadingSummary(false)
    }
  }

  useEffect(() => {
    if (summaryRequestId > 0) handleGenerateSummary()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryRequestId])

  useEffect(() => {
    if (!isRecording || !liveEnabled || loadingChat || segments.length < 4) return
    const enoughNewSegments = segments.length - lastLiveSegmentCountRef.current >= 5
    const enoughTime = Date.now() - lastLiveAtRef.current > 45_000
    if (!enoughNewSegments || !enoughTime) return

    lastLiveSegmentCountRef.current = segments.length
    lastLiveAtRef.current = Date.now()
    setLoadingChat(true)
    askMeetingAi(
      segments.slice(-12),
      'Give one concise live meeting insight: current topic, any decision, blocker, action item, or follow-up. If nothing important changed, say "No major update yet."',
      geminiApiKey,
      {
        attendees: meetingAttendees,
        domainTerms: meetingDomainTerms,
        domainContext: meetingDomainContext,
      }
    )
      .then(answer => {
        setMessages(current => [...current, { role: 'assistant', text: `Live update\n${answer}` }])
      })
      .finally(() => setLoadingChat(false))
  }, [geminiApiKey, isRecording, liveEnabled, loadingChat, meetingAttendees, meetingDomainContext, meetingDomainTerms, segments])

  const handleAsk = async (override?: string) => {
    const prompt = (override ?? question).trim()
    if (!prompt || loadingChat) return

    setQuestion('')
    setMessages(current => [...current, { role: 'user', text: prompt }])
    setLoadingChat(true)
    try {
      const answer = await askMeetingAi(segments, prompt, geminiApiKey, {
        attendees: meetingAttendees,
        domainTerms: meetingDomainTerms,
        domainContext: meetingDomainContext,
      })
      setMessages(current => [...current, { role: 'assistant', text: answer }])
    } finally {
      setLoadingChat(false)
    }
  }

  return (
    <aside className="hidden h-full w-[360px] shrink-0 border-l border-border bg-card/95 lg:flex lg:flex-col">
      <div className="border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-white">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">AI Meeting Chat</h2>
            <p className="text-xs text-muted-foreground">Ask about decisions, speakers, blockers, or dates.</p>
          </div>
        </div>
        {isRecording && (
          <button
            type="button"
            onClick={() => setLiveEnabled(value => !value)}
            className={`mt-3 rounded-md border px-2 py-1 text-xs font-medium ${liveEnabled ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600' : 'border-border text-muted-foreground'}`}
          >
            Live Gemini {liveEnabled ? 'On' : 'Off'}
          </button>
        )}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-4 p-4">
          {summary && (
            <div className="space-y-3 rounded-lg border border-border bg-background/70 p-3">
              <SummarySection title="Key discussion" items={summary.keyDiscussion} />
              <SummarySection title="Decisions" items={summary.decisions} />
              <SummarySection title="Blockers" items={summary.blockers} />
              <SummarySection title="Next steps" items={summary.nextSteps} />
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {examples.map(example => (
              <button
                key={example}
                type="button"
                onClick={() => handleAsk(example)}
                className="rounded-full border border-border bg-background px-2.5 py-1 text-left text-xs text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                {example}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {messages.length === 0 && (
              <div className="rounded-lg border border-dashed border-border bg-background/60 px-3 py-5 text-center text-sm text-muted-foreground">
                Ask meeting AI...
              </div>
            )}
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`rounded-lg px-3 py-2 text-sm leading-6 ${
                  message.role === 'user'
                    ? 'ml-8 bg-primary text-primary-foreground'
                    : 'mr-8 whitespace-pre-wrap border border-border bg-background text-foreground'
                }`}
              >
                {message.text}
              </div>
            ))}
            {loadingChat && (
              <div className="mr-8 flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Thinking
              </div>
            )}
          </div>
        </div>
      </ScrollArea>

      <div className="space-y-2 border-t border-border bg-card p-3">
        <Button
          className="h-9 w-full bg-gradient-to-r from-blue-600 to-violet-600 text-white hover:opacity-95"
          onClick={handleGenerateSummary}
          disabled={loadingSummary || segments.length === 0}
        >
          {loadingSummary ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          Generate Summary
        </Button>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            handleAsk()
          }}
        >
          <Input
            value={question}
            onChange={event => setQuestion(event.target.value)}
            placeholder="Ask meeting AI..."
            className="min-w-0 bg-background"
          />
          <Button type="submit" size="icon" disabled={!question.trim() || loadingChat} title="Send question">
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </aside>
  )
}

function formatSummaryForChat(summary: MeetingSummary) {
  return [
    formatSection('Key discussion', summary.keyDiscussion),
    formatSection('Decisions', summary.decisions),
    formatSection('Blockers', summary.blockers),
    formatSection('Next steps', summary.nextSteps),
  ].join('\n\n')
}

function formatSection(title: string, items: string[]) {
  return `${title}\n${items.map(item => `- ${item}`).join('\n')}`
}

function SummarySection({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-normal text-muted-foreground">{title}</h3>
        <Badge variant="secondary" className="h-5 rounded-md px-1.5 text-[11px]">{items.length}</Badge>
      </div>
      <ul className="space-y-1 text-sm leading-5 text-foreground">
        {items.map((item, index) => (
          <li key={`${title}-${index}`}>{item}</li>
        ))}
      </ul>
    </div>
  )
}
