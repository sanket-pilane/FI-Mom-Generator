import { useEffect, useRef, useState } from 'react'
import { Bot, Loader2, Send, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useMOMStore } from '../../store/momStore'
import { useMOMArchiveStore } from '../../store/momArchiveStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useMOMTemplateStore } from '../../store/momTemplateStore'
import { useTranscriptStore } from '../../store/transcriptStore'
import { generateFinalMOM, streamGenerateMOM } from '../../utils/momAi'
import { isLLMConfigured } from '../../utils/llmClient'
import { MarkdownText } from '@/components/ui/MarkdownText'
import type { GeneratedMOM } from '../../utils/momFormatter'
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
  const meetingType = useTranscriptStore(s => s.meetingType)
  const meetingStartTime = useTranscriptStore(s => s.meetingStartTime)
  const segments = useTranscriptStore(s => s.segments)
  const transcriptSource = useMOMStore(s => s.transcriptSource)
  const [answer, setAnswer] = useState('')
  const [streamingMessage, setStreamingMessage] = useState('')

  const meetingDurationMinutes = (
    transcriptSource === 'Current transcript' &&
    segments.length > 0 &&
    meetingStartTime != null
  )
    ? Math.max(1, Math.round((segments[segments.length - 1].timestamp - meetingStartTime) / 60000))
    : undefined
  const bottomRef = useRef<HTMLDivElement>(null)
  // Pre-generation refs — background MOM generation starts on mount using auto-resolved data.
  const preGenRef = useRef<Promise<GeneratedMOM> | null>(null)
  const preGenResult = useRef<GeneratedMOM | null>(null)
  const currentQuestion = questions[currentQuestionIndex]
  const answeredCount = questions.filter(question => question.answer || question.skipped).length

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatHistory])

  // Fields were pre-resolved in batch during TranscriptReview — just ask remaining unanswered questions.
  useEffect(() => {
    if (chatComplete) return
    if (!currentQuestion) { finishGapChat(); return }
    if (!currentQuestion.asked) markCurrentQuestionAsked()
  }, [chatComplete, currentQuestion, finishGapChat, markCurrentQuestionAsked])

  // Fire MOM generation in background as soon as user enters this step.
  // Uses auto-resolved answers already stamped onto questions by completeLayerOne.
  // If the user adds new manual answers, we regenerate with full context on button click.
  // Accessing store state directly so this effect only runs once on mount.
  useEffect(() => {
    const isClarify = useMOMStore.getState().questions.some(q => q.field === 'clarification')
    if (isClarify) return // Skip background pre-generation for clarification sessions

    if (!gapAnalysis || !isLLMConfigured() || preGenRef.current) return

    const { questions: q, transcriptText: tx } = useMOMStore.getState()
    const userAnswers = q
      .filter(item => item.answer && !item.skipped)
      .map(item => ({ field: item.field, question: item.question, answer: item.answer }))

    preGenRef.current = generateFinalMOM({
      meetingTitle: answerForField('meetingTitle', q) || gapAnalysis.meetingTitle || '',
      meetingDate: answerForField('meetingDate', q) || gapAnalysis.meetingDate || '',
      meetingTime: answerForField('meetingTime', q) || gapAnalysis.meetingTime || '',
      mode: answerForField('mode', q) || gapAnalysis.mode || '',
      meetingRecording: answerForField('meetingRecording', q) || gapAnalysis.meetingRecording || '',
      attendees: gapAnalysis.attendees,
      agenda: gapAnalysis.agenda,
      transcript: tx,
      userAnswers,
      meetingDurationMinutes,
      meetingType,
      template: getMOMTemplate(selectedTemplateId),
    }, geminiApiKey)

    preGenRef.current
      .then(result => { preGenResult.current = result })
      .catch(() => { preGenRef.current = null }) // failed — will regenerate on button click
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // intentional empty deps — accesses store state directly, fires once on mount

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
    const isClarify = questions.some(q => q.field === 'clarification')
    if (!isClarify && !gapAnalysis) return
    setGeneratingMOM(true)
    try {
      let mom: GeneratedMOM

      if (isClarify) {
        // Compile the clarification questions and answers
        const userAnswers = questions
          .filter(q => q.answer && !q.skipped)
          .map(q => ({ field: q.field, question: q.question, answer: q.answer }))
        const currentMOM = useMOMStore.getState().generatedMOM

        mom = await streamGenerateMOM({
          meetingTitle: currentMOM?.metadata.title || '',
          meetingDate: currentMOM?.metadata.date || '',
          meetingTime: currentMOM?.metadata.date_time || '',
          mode: currentMOM?.metadata.mode || '',
          meetingRecording: currentMOM?.metadata.meeting_recording || '',
          attendees: currentMOM?.metadata.attendees || [],
          agenda: currentMOM?.agenda_items || [],
          transcript: transcriptText,
          userAnswers,
          meetingDurationMinutes,
          meetingType,
          template: getMOMTemplate(selectedTemplateId),
        }, geminiApiKey, setStreamingMessage)
      } else {
        if (!gapAnalysis) return
        // Manual answers: user typed answers not auto-resolved from transcript
        const hasNewManualAnswers = questions.some(q => q.answer && !q.skipped && !q.resolvedFromTranscript)

        if (!hasNewManualAnswers && preGenResult.current) {
          // Best case: pre-gen complete and no new data → instant result
          mom = preGenResult.current
        } else if (!hasNewManualAnswers && preGenRef.current) {
          // Pre-gen still running, no new data → await the remainder (user spent time on questions)
          setStreamingMessage('Finalising MOM...')
          mom = await preGenRef.current
        } else {
          // User added new manual answers pre-gen didn't have → regenerate with full context (streaming)
          const userAnswers = questions
            .filter(q => q.answer && !q.skipped)
            .map(q => ({ field: q.field, question: q.question, answer: q.answer }))
          mom = await streamGenerateMOM({
            meetingTitle: answerForField('meetingTitle', questions) || gapAnalysis.meetingTitle || '',
            meetingDate: answerForField('meetingDate', questions) || gapAnalysis.meetingDate || '',
            meetingTime: answerForField('meetingTime', questions) || gapAnalysis.meetingTime || '',
            mode: answerForField('mode', questions) || gapAnalysis.mode || '',
            meetingRecording: answerForField('meetingRecording', questions) || gapAnalysis.meetingRecording || '',
            attendees: gapAnalysis.attendees,
            agenda: gapAnalysis.agenda,
            transcript: transcriptText,
            userAnswers,
            meetingDurationMinutes,
            meetingType,
            template: getMOMTemplate(selectedTemplateId),
          }, geminiApiKey, setStreamingMessage)
        }
      }

      setStreamingMessage('')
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
      setStreamingMessage('')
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
                  {message.role === 'ai' && <div className="mb-1 text-[11px] font-medium text-muted-foreground">Meeting 360</div>}
                  <div className={`rounded-lg px-3 py-2 text-sm leading-5 ${message.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>
                    {message.role === 'user'
                      ? message.text
                      : <MarkdownText text={message.text} />}
                  </div>
                </div>
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <div className="shrink-0 border-t border-border p-4">
        {chatComplete ? (
          <div className="flex flex-col items-end gap-2">
            {generationError && <div className="text-sm text-destructive">{generationError}</div>}
            {isGeneratingMOM && streamingMessage && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {streamingMessage}
              </div>
            )}
            <Button onClick={handleGenerateMOM} disabled={isGeneratingMOM}>
              {isGeneratingMOM && !streamingMessage && <Loader2 className="h-4 w-4 animate-spin" />}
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
                placeholder={currentQuestion?.asked ? 'Type your answer...' : 'Waiting for Meeting 360...'}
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
