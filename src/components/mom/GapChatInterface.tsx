import { useEffect, useRef, useState } from 'react'
import { Bot, Loader2, Send, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useMOMStore } from '../../store/momStore'
import { useMOMArchiveStore } from '../../store/momArchiveStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useMOMTemplateStore } from '../../store/momTemplateStore'
import { generateFinalMOM, lookupGapFieldInTranscript } from '../../utils/momAi'
import { saveGeneratedMOMToCloud } from '../../utils/cloudMoms'
import { getMOMTemplate } from '../../utils/momTemplates'

export function GapChatInterface() {
  const transcriptText = useMOMStore(s => s.transcriptText)
  const gapAnalysis = useMOMStore(s => s.gapAnalysis)
  const questions = useMOMStore(s => s.questions)
  const chatHistory = useMOMStore(s => s.chatHistory)
  const chatComplete = useMOMStore(s => s.chatComplete)
  const currentQuestionIndex = useMOMStore(s => s.currentQuestionIndex)
  const markCurrentQuestionAsked = useMOMStore(s => s.markCurrentQuestionAsked)
  const resolveCurrentQuestionFromTranscript = useMOMStore(s => s.resolveCurrentQuestionFromTranscript)
  const answerCurrentQuestion = useMOMStore(s => s.answerCurrentQuestion)
  const skipCurrentQuestion = useMOMStore(s => s.skipCurrentQuestion)
  const finishGapChat = useMOMStore(s => s.finishGapChat)
  const isGeneratingMOM = useMOMStore(s => s.isGeneratingMOM)
  const generationError = useMOMStore(s => s.generationError)
  const setGeneratingMOM = useMOMStore(s => s.setGeneratingMOM)
  const setGenerationError = useMOMStore(s => s.setGenerationError)
  const setGeneratedMOM = useMOMStore(s => s.setGeneratedMOM)
  const addGeneratedMOM = useMOMArchiveStore(s => s.addGeneratedMOM)
  const updateGeneratedMOMRecord = useMOMArchiveStore(s => s.updateGeneratedMOMRecord)
  const previousStep = useMOMStore(s => s.previousStep)
  const geminiApiKey = useSettingsStore(s => s.geminiApiKey)
  const selectedTemplateId = useMOMTemplateStore(s => s.selectedTemplateId)
  const [answer, setAnswer] = useState('')
  const [checkingQuestionId, setCheckingQuestionId] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const currentQuestion = questions[currentQuestionIndex]
  const answeredCount = questions.filter(question => question.answer || question.skipped).length

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatHistory, checkingQuestionId])

  useEffect(() => {
    if (chatComplete) return
    if (!currentQuestion) {
      finishGapChat()
      return
    }
    if (currentQuestion.asked) return

    let cancelled = false
    setCheckingQuestionId(currentQuestion.id)

    lookupGapFieldInTranscript(transcriptText, currentQuestion, geminiApiKey)
      .then(foundValue => {
        if (cancelled) return
        if (foundValue) {
          resolveCurrentQuestionFromTranscript(foundValue)
        } else {
          markCurrentQuestionAsked()
        }
      })
      .catch(() => {
        if (!cancelled) markCurrentQuestionAsked()
      })
      .finally(() => {
        if (!cancelled) setCheckingQuestionId('')
      })

    return () => {
      cancelled = true
    }
  }, [
    chatComplete,
    currentQuestion,
    finishGapChat,
    geminiApiKey,
    markCurrentQuestionAsked,
    resolveCurrentQuestionFromTranscript,
    transcriptText,
  ])

  const submitAnswer = (value: string) => {
    const cleanValue = value.trim()
    if (!cleanValue) return
    if (cleanValue.toLowerCase() === 'skip') {
      skipCurrentQuestion()
    } else {
      answerCurrentQuestion(cleanValue)
    }
    setAnswer('')
  }

  const handleGenerateMOM = async () => {
    if (!gapAnalysis) return
    setGeneratingMOM(true)
    try {
      const userAnswers = questions
        .filter(question => question.answer && !question.skipped)
        .map(question => ({
          field: question.field,
          question: question.question,
          answer: question.answer,
        }))
      const mom = await generateFinalMOM({
        meetingTitle: answerForField('meetingTitle', questions) || gapAnalysis.meetingTitle || '',
        meetingDate: answerForField('meetingDate', questions) || gapAnalysis.meetingDate || '',
        meetingTime: answerForField('meetingTime', questions) || gapAnalysis.meetingTime || '',
        mode: answerForField('mode', questions) || gapAnalysis.mode || '',
        meetingRecording: answerForField('meetingRecording', questions) || gapAnalysis.meetingRecording || '',
        attendees: gapAnalysis.attendees,
        agenda: gapAnalysis.agenda,
        transcript: transcriptText,
        userAnswers,
        template: getMOMTemplate(selectedTemplateId),
      }, geminiApiKey)
      setGeneratedMOM(mom)
      const record = addGeneratedMOM(mom)
      saveGeneratedMOMToCloud(record)
        .then(result => {
          if (result.status === 'synced') {
            updateGeneratedMOMRecord(record.id, {
              cloudId: result.cloudId,
              cloudSyncStatus: 'synced',
              cloudSyncError: undefined,
            })
          } else {
            updateGeneratedMOMRecord(record.id, {
              cloudSyncStatus: 'skipped',
              cloudSyncError: result.reason,
            })
          }
        })
        .catch(err => updateGeneratedMOMRecord(record.id, {
          cloudSyncStatus: 'failed',
          cloudSyncError: err instanceof Error ? err.message : String(err),
        }))
    } catch (err) {
      setGenerationError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 className="font-semibold">AI Chat Gaps</h2>
          <p className="text-xs text-muted-foreground">{answeredCount}/{questions.length} clarifications handled</p>
        </div>
        <Button variant="outline" onClick={previousStep}>Back</Button>
      </div>

      <ScrollArea className="min-h-0 flex-1 overflow-hidden">
        <div className="space-y-4 p-4">
          {chatHistory.map(message => (
            <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`flex max-w-[78%] items-start gap-2 ${message.role === 'user' ? 'flex-row-reverse' : ''}`}>
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${message.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                  {message.role === 'user' ? <UserRound className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </div>
                <div>
                  {message.role === 'ai' && <div className="mb-1 text-[11px] font-medium text-muted-foreground">FI MOM</div>}
                  <div className={`whitespace-pre-wrap rounded-lg px-3 py-2 text-sm leading-6 ${message.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>
                    {message.text}
                  </div>
                </div>
              </div>
            </div>
          ))}
          {checkingQuestionId && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Checking transcript once more...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <div className="shrink-0 border-t border-border p-4">
        {chatComplete ? (
          <div className="flex flex-col items-end gap-2">
            {generationError && <div className="text-sm text-destructive">{generationError}</div>}
            <Button onClick={handleGenerateMOM} disabled={isGeneratingMOM}>
              {isGeneratingMOM && <Loader2 className="h-4 w-4 animate-spin" />}
              Generate MOM
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {currentQuestion?.asked && currentQuestion.quickReplies.length ? (
              <div className="flex flex-wrap gap-2">
                {currentQuestion.quickReplies.map(reply => (
                  <Button key={reply} variant="outline" size="sm" onClick={() => submitAnswer(reply)}>
                    {reply}
                  </Button>
                ))}
              </div>
            ) : null}
            <div className="flex gap-2">
              <input
                value={answer}
                onChange={event => setAnswer(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') submitAnswer(answer)
                }}
                placeholder={currentQuestion?.asked ? 'Type your answer...' : 'Waiting for FI MOM...'}
                disabled={!currentQuestion?.asked}
                className="h-9 flex-1 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:border-primary disabled:opacity-60"
              />
              {currentQuestion?.allowSkip && (
                <Button variant="outline" onClick={skipCurrentQuestion} disabled={!currentQuestion.asked}>
                  Skip
                </Button>
              )}
              <Button onClick={() => submitAnswer(answer)} disabled={!answer.trim() || !currentQuestion?.asked} title="Send answer">
                <Send className="h-4 w-4" />
                Send
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function answerForField(field: string, questions: Array<{ field: string; answer: string; skipped: boolean }>) {
  return questions.find(question => question.field === field && !question.skipped)?.answer.trim() || ''
}
