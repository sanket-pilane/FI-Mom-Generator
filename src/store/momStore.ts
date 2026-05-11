import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { GeneratedMOM } from '../utils/momFormatter'

export type MOMStep = 'review' | 'gaps' | 'preview'

export const MOM_STEPS: MOMStep[] = ['review', 'gaps', 'preview']

export interface GapQuestion {
  id: string
  field: string
  question: string
  quickReplies: string[]
  allowSkip: boolean
  answer: string
  skipped: boolean
  asked: boolean
  resolvedFromTranscript: string
}

export interface ChatMessage {
  id: string
  role: 'ai' | 'user'
  text: string
  createdAt: number
}

export interface GapAnalysis {
  meetingTitle: string | null
  meetingDate: string | null
  meetingTime: string | null
  mode: string | null
  meetingRecording: string | null
  attendees: Array<{ name: string; role: string }>
  agenda: string[]
  missingFields: string[]
  confidence: {
    pointsDiscussed: number
    decisions: number
    actionItems: number
  }
  extractedPoints: string[]
  extractedDecisions: string[]
  extractedActionItems: string[]
}

const EMPTY_GAP_ANALYSIS: GapAnalysis = {
  meetingTitle: null,
  meetingDate: null,
  meetingTime: null,
  mode: null,
  meetingRecording: null,
  attendees: [],
  agenda: [],
  missingFields: [],
  confidence: { pointsDiscussed: 0, decisions: 0, actionItems: 0 },
  extractedPoints: [],
  extractedDecisions: [],
  extractedActionItems: [],
}

interface MOMState {
  currentStep: MOMStep
  maxStepIndex: number
  transcriptText: string
  originalTranscriptText: string
  transcriptSource: string
  workflowStartedAt: number | null
  isProcessing: boolean
  processingMessage: string
  processingError: string
  gapAnalysis: GapAnalysis | null
  questions: GapQuestion[]
  currentQuestionIndex: number
  chatHistory: ChatMessage[]
  chatComplete: boolean
  isGeneratingMOM: boolean
  generationError: string
  generatedMOM: GeneratedMOM | null
  setTranscript: (text: string, source: string) => void
  setProcessing: (message: string) => void
  setProcessingError: (message: string) => void
  setRepairedAndSkipGaps: (repairedTranscript: string, detectedGaps?: GapAnalysis) => void
  completeLayerOne: (repairedTranscript: string, gapAnalysis: GapAnalysis, autoResolved?: Record<string, string>) => void
  markCurrentQuestionAsked: () => void
  resolveCurrentQuestionFromTranscript: (answer: string) => void
  appendChatMessage: (role: ChatMessage['role'], text: string) => void
  goToStep: (step: MOMStep) => void
  nextStep: () => void
  previousStep: () => void
  answerCurrentQuestion: (answer: string) => void
  skipCurrentQuestion: () => void
  finishGapChat: () => void
  setGeneratingMOM: (value: boolean) => void
  setGenerationError: (message: string) => void
  setGeneratedMOM: (mom: GeneratedMOM) => void
  updateGeneratedMOM: (mom: GeneratedMOM) => void
  resetMOM: () => void
}

const defaultQuestions: GapQuestion[] = []

export const useMOMStore = create<MOMState>()(
  persist(
    (set, get) => ({
  currentStep: 'review',
  maxStepIndex: 0,
  transcriptText: '',
  originalTranscriptText: '',
  transcriptSource: '',
  workflowStartedAt: null,
  isProcessing: false,
  processingMessage: '',
  processingError: '',
  gapAnalysis: null,
  questions: defaultQuestions,
  currentQuestionIndex: 0,
  chatHistory: [],
  chatComplete: false,
  isGeneratingMOM: false,
  generationError: '',
  generatedMOM: null,

  setTranscript: (text, source) => set({
    transcriptText: text,
    originalTranscriptText: text,
    transcriptSource: source,
    workflowStartedAt: Date.now(),
    isProcessing: false,
    processingMessage: '',
    processingError: '',
    gapAnalysis: null,
    generatedMOM: null,
    isGeneratingMOM: false,
    generationError: '',
    currentStep: 'review',
    maxStepIndex: 0,
    currentQuestionIndex: 0,
    chatHistory: [],
    chatComplete: false,
    questions: defaultQuestions,
  }),

  setProcessing: (message) => set({
    isProcessing: true,
    processingMessage: message,
    processingError: '',
  }),

  setProcessingError: (message) => set({
    isProcessing: false,
    processingMessage: '',
    processingError: message,
  }),

  setRepairedAndSkipGaps: (repairedTranscript, detectedGaps) => set({
    transcriptText: repairedTranscript,
    isProcessing: false,
    processingMessage: '',
    processingError: '',
    gapAnalysis: detectedGaps ?? EMPTY_GAP_ANALYSIS,
    questions: [],
    chatComplete: true,
    chatHistory: [],
    currentQuestionIndex: 0,
    maxStepIndex: Math.max(get().maxStepIndex, 1),
  }),

  completeLayerOne: (repairedTranscript, gapAnalysis, autoResolved) => {
    const allQuestions = buildQuestionsFromGaps(gapAnalysis)
    const questions = autoResolved
      ? allQuestions.map(q => {
          const answer = autoResolved[q.id]
          return answer ? { ...q, answer, resolvedFromTranscript: answer, asked: true } : q
        })
      : allQuestions
    const firstUnansweredIndex = questions.findIndex(q => !q.answer && !q.skipped)
    const unansweredCount = questions.filter(q => !q.answer && !q.skipped).length
    set({
      transcriptText: repairedTranscript,
      gapAnalysis,
      questions,
      currentQuestionIndex: firstUnansweredIndex >= 0 ? firstUnansweredIndex : questions.length,
      chatHistory: [createMessage('ai', buildGreeting(gapAnalysis, unansweredCount))],
      chatComplete: false,
      isProcessing: false,
      processingMessage: '',
      processingError: '',
      currentStep: 'gaps',
      maxStepIndex: 1,
    })
  },

  markCurrentQuestionAsked: () => set(state => ({
    questions: state.questions.map((question, index) =>
      index === state.currentQuestionIndex ? { ...question, asked: true } : question
    ),
    chatHistory: state.questions[state.currentQuestionIndex]?.asked
      ? state.chatHistory
      : [...state.chatHistory, createMessage('ai', state.questions[state.currentQuestionIndex]?.question ?? '')].filter(message => message.text),
  })),

  resolveCurrentQuestionFromTranscript: (answer) => set(state => {
    const questions = state.questions.map((question, index) =>
      index === state.currentQuestionIndex ? { ...question, answer, resolvedFromTranscript: answer, asked: true } : question
    )
    return moveToNextQuestion(state, questions)
  }),

  appendChatMessage: (role, text) => set(state => ({
    chatHistory: [...state.chatHistory, createMessage(role, text)],
  })),

  goToStep: (step) => {
    const index = MOM_STEPS.indexOf(step)
    if (index <= get().maxStepIndex) set({ currentStep: step })
  },

  nextStep: () => {
    const index = MOM_STEPS.indexOf(get().currentStep)
    const nextIndex = Math.min(index + 1, MOM_STEPS.length - 1)
    set({ currentStep: MOM_STEPS[nextIndex], maxStepIndex: Math.max(get().maxStepIndex, nextIndex) })
  },

  previousStep: () => {
    const index = MOM_STEPS.indexOf(get().currentStep)
    set({ currentStep: MOM_STEPS[Math.max(index - 1, 0)] })
  },

  answerCurrentQuestion: (answer) => set(state => {
    const questions = state.questions.map((question, index) =>
      index === state.currentQuestionIndex ? { ...question, answer, asked: true } : question
    )
    return moveToNextQuestion({
      ...state,
      chatHistory: [...state.chatHistory, createMessage('user', answer)],
    }, questions)
  }),

  skipCurrentQuestion: () => set(state => {
    const questions = state.questions.map((question, index) =>
      index === state.currentQuestionIndex ? { ...question, skipped: true, asked: true, answer: 'Skipped' } : question
    )
    return moveToNextQuestion({
      ...state,
      chatHistory: [...state.chatHistory, createMessage('user', 'Skip')],
    }, questions)
  }),

  finishGapChat: () => set(state => {
    if (state.chatComplete) return state
    return {
      chatComplete: true,
      chatHistory: [...state.chatHistory, createMessage('ai', buildFinalSummary(state.gapAnalysis, state.questions))],
    }
  }),

  setGeneratingMOM: (value) => set({
    isGeneratingMOM: value,
    generationError: value ? '' : get().generationError,
  }),

  setGenerationError: (message) => set({
    isGeneratingMOM: false,
    generationError: message,
  }),

  setGeneratedMOM: (mom) => set({
    generatedMOM: mom,
    isGeneratingMOM: false,
    generationError: '',
    currentStep: 'preview',
    maxStepIndex: 2,
  }),

  updateGeneratedMOM: (mom) => set({ generatedMOM: mom }),

  resetMOM: () => set({
    currentStep: 'review',
    maxStepIndex: 0,
    transcriptText: '',
    originalTranscriptText: '',
    transcriptSource: '',
    workflowStartedAt: null,
    isProcessing: false,
    processingMessage: '',
    processingError: '',
    gapAnalysis: null,
    questions: defaultQuestions,
    currentQuestionIndex: 0,
    chatHistory: [],
    chatComplete: false,
    isGeneratingMOM: false,
    generationError: '',
    generatedMOM: null,
  }),
    }),
    {
      name: 'fi-mom-workflow',
      version: 2,
      migrate: (persistedState: unknown, version: number) => {
        const state = persistedState as any
        if (version < 2 && state?.generatedMOM && !state.generatedMOM?.metadata) {
          state.generatedMOM = migrateOldMOMSchema(state.generatedMOM)
        }
        return state
      },
      partialize: (s) => ({
        currentStep: s.currentStep,
        maxStepIndex: s.maxStepIndex,
        transcriptText: s.transcriptText,
        originalTranscriptText: s.originalTranscriptText,
        transcriptSource: s.transcriptSource,
        workflowStartedAt: s.workflowStartedAt,
        gapAnalysis: s.gapAnalysis,
        questions: s.questions,
        currentQuestionIndex: s.currentQuestionIndex,
        chatHistory: s.chatHistory,
        chatComplete: s.chatComplete,
        generatedMOM: s.generatedMOM,
      }),
    }
  )
)

export function buildQuestionsFromGaps(gapAnalysis: GapAnalysis) {
  const missing = new Set(gapAnalysis.missingFields)
  const questions: GapQuestion[] = []

  if (missing.has('meetingTitle')) {
    questions.push(createQuestion('meetingTitle', 'meetingTitle', 'What should the meeting title be?'))
  }
  if (missing.has('meetingDate')) {
    questions.push(createQuestion('meetingDate', 'meetingDate', 'What was the date of this meeting?'))
  }
  if (missing.has('meetingTime')) {
    questions.push(createQuestion('meetingTime', 'meetingTime', 'What time did the meeting start and end?'))
  }
  if (missing.has('mode')) {
    questions.push(createQuestion('mode', 'mode', 'Was this an online or in-person meeting?', ['Online', 'Offline', 'Hybrid']))
  }
  if (missing.has('meetingRecording')) {
    questions.push(createQuestion('meetingRecording', 'meetingRecording', 'Do you have a recording link to attach? (you can skip this)', [], true))
  }

  gapAnalysis.attendees
    .filter(attendee => !attendee.role.trim())
    .forEach(attendee => {
      questions.push(createQuestion(
        `attendee-role-${slugify(attendee.name)}`,
        'attendees',
        `I see ${attendee.name} attended. What is their role? (e.g. Client, Vendor, Project Lead)`,
        ['Client', 'Vendor', 'Project Lead'],
        true
      ))
    })

  if (missing.has('attendees') && gapAnalysis.attendees.length === 0) {
    questions.push(createQuestion('attendees', 'attendees', 'Who attended the meeting, and what were their roles?'))
  }

  if (missing.has('agenda')) {
    const agendaText = gapAnalysis.agenda.length ? gapAnalysis.agenda.join(', ') : 'no clear agenda items'
    questions.push(createQuestion('agenda', 'agenda', `I identified these agenda items: ${agendaText}. Should I add, remove, or change any?`, ['Yes', 'No'], true))
  }

  if (missing.has('actionItems')) {
    const actionItems = gapAnalysis.extractedActionItems.length ? gapAnalysis.extractedActionItems : ['the pending action item']
    actionItems.forEach((task, index) => {
      questions.push(createQuestion(`action-owner-${index}`, 'actionItems', `For the action '${task}', who is the owner?`, [], true))
      questions.push(createQuestion(`action-priority-${index}`, 'actionPriority', `What priority is '${task}'? High / Medium / Low`, ['High', 'Medium', 'Low'], true))
    })
  }

  questions.push(createQuestion('nextMeetingDate', 'nextMeetingDate', 'Was a next meeting date mentioned or decided?', ['Yes', 'No'], true))

  return questions
}

function createQuestion(id: string, field: string, question: string, quickReplies: string[] = [], allowSkip = false): GapQuestion {
  return {
    id,
    field,
    question,
    quickReplies,
    allowSkip,
    answer: '',
    skipped: false,
    asked: false,
    resolvedFromTranscript: '',
  }
}

function moveToNextQuestion(state: MOMState, questions: GapQuestion[]) {
  const nextIndex = questions.findIndex(question => !question.answer && !question.skipped)
  return {
    questions,
    currentQuestionIndex: nextIndex >= 0 ? nextIndex : questions.length,
    chatHistory: state.chatHistory,
  }
}

function createMessage(role: ChatMessage['role'], text: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    text,
    createdAt: Date.now(),
  }
}

function buildGreeting(gapAnalysis: GapAnalysis, questionCount: number) {
  const agendaCount = gapAnalysis.agenda.length
  const decisionCount = gapAnalysis.extractedDecisions.length
  const actionCount = gapAnalysis.extractedActionItems.length
  const details = questionCount > 0
    ? 'I need a few more details to complete the MOM. Let me ask you quickly.'
    : 'I have enough information to draft the MOM.'

  return `I've analyzed the transcript. I found ${agendaCount} agenda items, ${decisionCount} decisions, and ${actionCount} action items. ${details}`
}

function buildFinalSummary(gapAnalysis: GapAnalysis | null, questions: GapQuestion[]) {
  const lines = ["Great, I have everything I need. Here's what I'll include in the MOM:"]

  if (gapAnalysis?.meetingTitle) lines.push(`- Title: ${gapAnalysis.meetingTitle}`)
  if (gapAnalysis?.meetingDate) lines.push(`- Date: ${gapAnalysis.meetingDate}`)
  if (gapAnalysis?.meetingTime) lines.push(`- Time: ${gapAnalysis.meetingTime}`)
  if (gapAnalysis?.mode) lines.push(`- Mode: ${gapAnalysis.mode}`)
  if (gapAnalysis?.meetingRecording) lines.push(`- Recording: ${gapAnalysis.meetingRecording}`)
  if (gapAnalysis?.attendees.length) {
    lines.push(`- Attendees: ${gapAnalysis.attendees.map(a => a.role ? `${a.name} (${a.role})` : a.name).join(', ')}`)
  }
  if (gapAnalysis?.agenda.length) lines.push(`- Agenda: ${gapAnalysis.agenda.join(', ')}`)
  if (gapAnalysis?.extractedDecisions.length) lines.push(`- Decisions: ${gapAnalysis.extractedDecisions.join('; ')}`)
  if (gapAnalysis?.extractedActionItems.length) lines.push(`- Action items: ${gapAnalysis.extractedActionItems.join('; ')}`)

  questions
    .filter(question => question.answer && !question.skipped)
    .forEach(question => lines.push(`- ${question.field}: ${question.answer}`))

  return lines.join('\n')
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'attendee'
}

function migrateOldMOMSchema(value: any) {
  if (!value || value.metadata) return value
  const vendorItems = Array.isArray(value.actionItemsVendor)
    ? value.actionItemsVendor.map((item: any, i: number) => ({
        serial: item?.serial ?? i + 1, task: item?.task ?? '', owner: item?.owner ?? '',
        group: 'Vendor/Dev Team', priority: migrateOldPriority(item?.priority), due_date: '',
      })).filter((item: any) => item.task)
    : []
  const clientItems = Array.isArray(value.actionItemsClient)
    ? value.actionItemsClient.map((item: any, i: number) => ({
        serial: item?.serial ?? i + 1, task: item?.task ?? '', owner: item?.owner ?? '',
        group: 'Client', priority: migrateOldPriority(item?.priority), due_date: '',
      })).filter((item: any) => item.task)
    : []
  return {
    metadata: {
      title: value.meetingTitle ?? '', meeting_type: '', date: value.meetingDate ?? '',
      date_time: value.meetingTime ?? '', mode: value.mode ?? '',
      meeting_recording: value.meetingRecording ?? '', duration: '', facilitator: '',
      attendees: Array.isArray(value.attendees) ? value.attendees : [],
    },
    executive_summary: '',
    agenda_items: Array.isArray(value.agenda) ? value.agenda : [],
    key_discussions: Array.isArray(value.pointsDiscussed)
      ? value.pointsDiscussed.map((p: any) => ({
          topic: p?.topic ?? '', summary: p?.discussion ?? '', outcome: p?.outcome ?? '',
        })).filter((d: any) => d.topic || d.summary)
      : [],
    decisions: Array.isArray(value.decisions)
      ? value.decisions.map((d: any) => ({
          decision: d?.decision ?? '', decided_by: d?.owner ?? '', rationale: d?.reason ?? '',
        })).filter((d: any) => d.decision)
      : [],
    action_items: [...vendorItems, ...clientItems].map((item, i) => ({ ...item, serial: i + 1 })),
    risks_and_concerns: [], next_steps: '',
    next_meeting: typeof value.nextMeetingDate === 'string' ? value.nextMeetingDate : null,
    low_confidence_items: [], clarification_questions: [],
  }
}

function migrateOldPriority(value: unknown): 'High' | 'Medium' | 'Low' {
  const t = (typeof value === 'string' ? value : '').toLowerCase()
  if (t === 'high') return 'High'
  if (t === 'low') return 'Low'
  return 'Medium'
}
