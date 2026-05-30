import { useRef, useState } from 'react'
import { Bot, Send, Sparkles, Mic, MicOff } from 'lucide-react'
import { toast } from 'sonner'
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
  const runningSummary = useTranscriptStore(s => s.runningSummary)
  const geminiApiKey = useSettingsStore(s => s.geminiApiKey)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loadingChat, setLoadingChat] = useState(false)
  const [waitingForFirstToken, setWaitingForFirstToken] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const toggleDictation = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast.error('Speech recognition not supported in this browser.')
      return
    }

    if (isListening) {
      if ((window as any)._activeRecognition) {
        try {
          (window as any)._activeRecognition.stop()
        } catch (e) {
          console.error(e)
        }
      }
      setIsListening(false)
      return
    }

    const recognition = new SpeechRecognition()
    recognition.continuous = false
    recognition.interimResults = false
    recognition.lang = 'en-US'

    recognition.onstart = () => {
      setIsListening(true)
      toast.info('Listening for your voice...', { duration: 2000 })
    }

    recognition.onerror = (e: any) => {
      console.error('Speech recognition error:', e)
      setIsListening(false)
      toast.error('Voice dictation failed. Try again.')
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognition.onresult = (event: any) => {
      const resultText = event.results[0][0].transcript
      if (resultText) {
        setQuestion(prev => {
          const spacing = prev ? ' ' : ''
          return prev + spacing + resultText
        })
      }
    }

    (window as any)._activeRecognition = recognition
    recognition.start()
  }

  const handleAsk = async (override?: string) => {
    const prompt = (override ?? question).trim()
    if (!prompt || loadingChat) return

    const assistantId = createMessageId()
    setQuestion('')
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
      }, runningSummary)

      if (!answer) {
        answer = 'This was not discussed in the meeting.'
        setMessages(current => current.map(message =>
          message.id === assistantId ? { ...message, text: answer } : message
        ))
      }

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
        className="w-full max-w-[460px] gap-0 border-l border-border/60 p-0 text-foreground sm:max-w-[460px]"
      >
        <SheetHeader className="border-b border-border/50 px-5 py-5">
          <div className="flex items-start gap-3 pr-9">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,rgba(139,92,246,0.94),rgba(45,212,191,0.82))] text-white shadow-soft">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <SheetTitle className="text-base text-foreground">AI Meeting Chat</SheetTitle>
              <SheetDescription className="mt-0.5 text-xs text-muted-foreground">
                Ask about decisions, speakers, blockers, or dates.
              </SheetDescription>
            </div>
          </div>

        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-4 px-5 py-5">
            {messages.length === 0 && (
              <div className="surface-panel rounded-[1.5rem] border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                Ask meeting AI...
              </div>
            )}

            {messages.map(message => (
              <div
                key={message.id}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-[1.35rem] px-4 py-3 text-sm leading-6 shadow-soft ${
                    message.role === 'user'
                      ? 'border border-primary/25 bg-[linear-gradient(180deg,rgba(139,92,246,0.96),rgba(124,58,237,0.88))] text-white'
                      : 'surface-panel text-foreground'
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

        <div className="space-y-3 border-t border-border/50 p-5">
          <Button
            className="h-10 w-full"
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
              className="min-w-0"
              disabled={loadingChat}
            />
            <Button
              type="button"
              size="icon-lg"
              variant={isListening ? 'destructive' : 'outline'}
              onClick={toggleDictation}
              disabled={loadingChat}
              title={isListening ? 'Stop listening' : 'Dictate question with voice'}
              className={`shrink-0 transition-all ${isListening ? 'animate-pulse' : ''}`}
            >
              {isListening ? <MicOff className="h-4 w-4 animate-pulse" /> : <Mic className="h-4 w-4 text-primary" />}
            </Button>
            <Button
              type="submit"
              size="icon-lg"
              disabled={!question.trim() || loadingChat}
              title="Send question"
              className="shrink-0"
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

function createMessageId() {
  return crypto.randomUUID()
}
