import { useMemo, useRef, useState } from 'react'
import { Bot, Send, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useSettingsStore } from '../store/settingsStore'
import { useTranscriptStore } from '../store/transcriptStore'
import { streamMeetingAiAnswer } from '../utils/meetingAi'
import { MarkdownText } from '@/components/ui/MarkdownText'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function MeetingAiPanel({ open, onOpenChange }: Props) {
  const segments = useTranscriptStore(s => s.segments)
  const geminiApiKey = useSettingsStore(s => s.geminiApiKey)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loadingChat, setLoadingChat] = useState(false)
  const [waitingForFirstToken, setWaitingForFirstToken] = useState(false)
  const [followUps, setFollowUps] = useState<string[]>([])
  const scrollRef = useRef<HTMLDivElement>(null)

  const suggestions = useMemo(() => {
    const speaker = getPrimarySpeaker(segments.map(segment => segment.speakerName))
    return followUps.length > 0 ? followUps : [
      'What decisions were made?',
      'Who mentioned Zoho?',
      `Summarize ${speaker}'s points`,
      'What deadlines were discussed?',
    ]
  }, [followUps, segments])

  const handleAsk = async (override?: string) => {
    const prompt = (override ?? question).trim()
    if (!prompt || loadingChat) return

    const assistantId = createMessageId()
    setQuestion('')
    setFollowUps([])
    setLoadingChat(true)
    setWaitingForFirstToken(true)
    setMessages(current => [
      ...current,
      { id: createMessageId(), role: 'user', text: prompt },
      { id: assistantId, role: 'assistant', text: '' },
    ])

    let answer = ''
    try {
      answer = await streamMeetingAiAnswer(segments, prompt, geminiApiKey, delta => {
        setWaitingForFirstToken(false)
        setMessages(current => current.map(message =>
          message.id === assistantId ? { ...message, text: `${message.text}${delta}` } : message
        ))
        requestAnimationFrame(() => scrollRef.current?.scrollIntoView({ behavior: 'smooth' }))
      })

      if (!answer) {
        answer = 'This was not discussed in the meeting.'
        setMessages(current => current.map(message =>
          message.id === assistantId ? { ...message, text: answer } : message
        ))
      }

      setFollowUps(buildFollowUps(prompt, answer))
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini could not answer this question.'
      setWaitingForFirstToken(false)
      setMessages(current => current.map(item =>
        item.id === assistantId ? { ...item, text: message } : item
      ))
    } finally {
      setLoadingChat(false)
      setWaitingForFirstToken(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full max-w-[440px] gap-0 border-l border-slate-700 bg-[#0B1020] p-0 text-slate-100 sm:max-w-[440px]"
      >
        <SheetHeader className="border-b border-slate-800 px-5 py-4">
          <div className="flex items-start gap-3 pr-9">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white shadow-sm">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <SheetTitle className="text-base font-semibold text-white">AI Meeting Chat</SheetTitle>
              <SheetDescription className="mt-0.5 text-xs text-slate-400">
                Ask about decisions, speakers, blockers, or dates.
              </SheetDescription>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {suggestions.map(suggestion => (
              <button
                key={suggestion}
                type="button"
                onClick={() => handleAsk(suggestion)}
                disabled={loadingChat}
                className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-left text-xs font-medium text-slate-300 transition hover:border-violet-500/60 hover:bg-violet-500/10 hover:text-white disabled:opacity-50"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1 bg-[#0B1020]">
          <div className="space-y-4 px-5 py-5">
            {messages.length === 0 && (
              <div className="rounded-lg border border-dashed border-slate-700 bg-slate-900/70 px-4 py-8 text-center text-sm text-slate-400">
                Ask meeting AI...
              </div>
            )}

            {messages.map(message => (
              <div
                key={message.id}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-lg px-3 py-2 text-sm leading-6 shadow-sm ${
                    message.role === 'user'
                      ? 'bg-violet-600 text-white'
                      : 'border border-slate-700 bg-slate-900 text-slate-100'
                  }`}
                >
                  {message.role === 'user'
                    ? message.text
                    : message.text
                      ? <MarkdownText text={message.text} />
                      : (waitingForFirstToken ? <TypingDots /> : null)}
                </div>
              </div>
            ))}
            <div ref={scrollRef} />
          </div>
        </ScrollArea>

        <div className="space-y-3 border-t border-slate-800 bg-[#0B1020] p-4">
          <Button
            className="h-9 w-full bg-violet-600 text-white hover:bg-violet-500"
            onClick={() => handleAsk('Generate a concise meeting summary covering main topics, decisions, action items, blockers, and deadlines.')}
            disabled={loadingChat || segments.length === 0}
          >
            <Sparkles className="h-4 w-4" />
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
              className="h-10 min-w-0 border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500"
            />
            <Button
              type="submit"
              size="icon-lg"
              disabled={!question.trim() || loadingChat}
              title="Send question"
              className="bg-violet-600 text-white hover:bg-violet-500"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  )
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-1">
      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.2s]" />
      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.1s]" />
      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
    </span>
  )
}

function getPrimarySpeaker(names: string[]) {
  const name = names.find(candidate => {
    const clean = candidate.trim()
    return clean && !/^unknown/i.test(clean) && !/^speaker\s*\d+$/i.test(clean)
  })

  return name?.trim() || 'Speaker 1'
}

function buildFollowUps(question: string, answer: string) {
  const lower = `${question} ${answer}`.toLowerCase()
  const followUps = ['What action items came from that?']

  if (lower.includes('decision')) followUps.push('Who owns the next step?')
  if (lower.includes('deadline') || lower.includes('date')) followUps.push('Which dates need follow-up?')
  if (lower.includes('blocker') || lower.includes('issue') || lower.includes('risk')) followUps.push('What blockers need escalation?')
  if (!followUps.includes('What was discussed next?')) followUps.push('What was discussed next?')

  return followUps.slice(0, 3)
}

function createMessageId() {
  return crypto.randomUUID()
}
