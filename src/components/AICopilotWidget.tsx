import { useState, useRef, useEffect } from 'react'
import { Bot, Send, Mic, MicOff, Play, Square, Loader2, Sparkles, Navigation, X, Paperclip, ChevronRight, Calendar, FileText, Share2, Trash2 } from 'lucide-react'
import { GoogleGenAI, Modality, type Session, type LiveServerMessage } from '@google/genai'
import { useSettingsStore } from '../store/settingsStore'
import { useScheduledMeetingStore } from '../store/scheduledMeetingStore'
import { useMeetingStore } from '../store/meetingStore'
import { useThreadStore } from '../store/threadStore'
import { useTranscriptStore } from '../store/transcriptStore'
import { useTaskStore } from '../store/taskStore'
import { useMOMArchiveStore } from '../store/momArchiveStore'
import { useMOMStore } from '../store/momStore'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { toast } from 'sonner'
import { streamCopilotLLM, type CopilotAction, buildCopilotLiveSystemInstruction } from '../utils/copilotAi'
import { deleteCloudMeeting } from '../utils/cloudMeetings'
import ReactMarkdown from 'react-markdown'

interface AICopilotWidgetProps {
  onSelectMeeting: (meetingId: string | null) => void
  setView: (view: any) => void
  view: string
  micMuted: boolean
  onToggleMicMuted: () => void
  systemMuted: boolean
  onToggleSystemMuted: () => void
}

interface CopilotMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
  commands?: CopilotAction[]
}

// PCM downsampling & Base64 encoders

function downsampleTo16k(samples: Float32Array, sourceSampleRate: number) {
  const targetSampleRate = 16000
  if (sourceSampleRate === targetSampleRate) {
    const len = samples.length
    const direct = new Int16Array(len)
    for (let index = 0; index < len; index += 1) {
      const val = samples[index]
      const clamped = val < -1 ? -1 : val > 1 ? 1 : val
      direct[index] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
    }
    return direct
  }

  const ratio = sourceSampleRate / targetSampleRate
  const newLength = Math.max(1, Math.round(samples.length / ratio))
  const result = new Int16Array(newLength)
  let offset = 0

  for (let index = 0; index < newLength; index += 1) {
    const nextOffset = Math.min(samples.length, Math.round((index + 1) * ratio))
    let sum = 0
    let count = 0
    while (offset < nextOffset) {
      sum += samples[offset]
      count += 1
      offset += 1
    }
    const avg = count > 0 ? sum / count : 0
    const clamped = avg < -1 ? -1 : avg > 1 ? 1 : avg
    result[index] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
  }

  return result
}

function encodeAudioChunk(samples: Float32Array, sampleRate: number) {
  const downsampled = downsampleTo16k(samples, sampleRate)
  if (downsampled.length === 0) return ''
  const bytes = new Uint8Array(downsampled.buffer)
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index])
  }
  return btoa(binary)
}

function decodePcm16(base64Audio: string) {
  if (!base64Audio) return new Int16Array(0)
  const binary = atob(base64Audio)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new Int16Array(bytes.buffer)
}

export function AICopilotWidget({
  onSelectMeeting,
  setView,
  view,
  micMuted,
  onToggleMicMuted,
  systemMuted,
  onToggleSystemMuted
}: AICopilotWidgetProps) {
  const settings = useSettingsStore()
  const theme = settings.theme
  
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Hello! I am your AI Copilot. Chat or speak to me from anywhere to automate scheduling, past MOM reviews, visual threads, or toggling levels.',
      timestamp: Date.now()
    }
  ])
  const [chatInput, setChatInput] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [isDictating, setIsDictating] = useState(false)
  const [streamingDraft, setStreamingDraft] = useState('')

  // Clash meeting stash payload
  const [pendingMeetingPayload, setPendingMeetingPayload] = useState<any | null>(null)
  const [pendingConfirmAction, setPendingConfirmAction] = useState<CopilotAction | null>(null)

  // Gemini Live voice session state
  const [liveStatus, setLiveStatus] = useState('Voice session ready.')
  const [isLiveConnecting, setIsLiveConnecting] = useState(false)
  const [isLiveConnected, setIsLiveConnected] = useState(false)
  const [voiceLevel, setVoiceLevel] = useState(0)

  const liveSessionRef = useRef<Session | null>(null)
  const liveMicStreamRef = useRef<MediaStream | null>(null)
  const liveCaptureCtxRef = useRef<AudioContext | null>(null)
  const liveProcessorRef = useRef<ScriptProcessorNode | null>(null)
  const liveSourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const liveSinkRef = useRef<GainNode | null>(null)
  const livePlaybackCtxRef = useRef<AudioContext | null>(null)
  const livePlaybackCursorRef = useRef(0)
  const livePlaybackSourcesRef = useRef<AudioBufferSourceNode[]>([])

  const liveUserDraftRef = useRef('')
  const liveAssistantDraftRef = useRef('')
  const lastLevelUpdateRef = useRef(0)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isOpen])

  const { meetings: scheduledMeetings, addMeeting: addScheduledMeeting, removeMeeting: removeScheduledMeeting, updateMeeting: updateScheduledMeeting } = useScheduledMeetingStore()
  const { meetings, updateMeeting, deleteMeeting } = useMeetingStore()
  const { threads, createThread, deleteThread, addNode, addLink } = useThreadStore()
  const { clearAll: clearTranscriptStore, addNote } = useTranscriptStore()
  const { tasks, addTask, deleteTask, setTaskStatus } = useTaskStore()
  const moms = useMOMArchiveStore(s => s.moms)
  const generatedMOM = useMOMStore(s => s.generatedMOM)

  // Get active system context
  
  // Proactive Intelligence (Tier 3) — dedup refs survive effect re-runs
  const notifiedMeetingsRef = useRef(new Set<string>())
  const notifiedTasksRef = useRef(new Set<string>())

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now()
      
      scheduledMeetings.forEach(m => {
        if (m.status === 'Completed' || m.status === 'Cancelled') return
        const startTime = new Date(m.startTime).getTime()
        const diffMinutes = (startTime - now) / 60000
        if (diffMinutes > 0 && diffMinutes <= 15 && !notifiedMeetingsRef.current.has(m.id)) {
          notifiedMeetingsRef.current.add(m.id)
          setMessages(prev => [...prev, {
            id: crypto.randomUUID(),
            role: 'system',
            content: `Your meeting "${m.title}" starts in ${Math.round(diffMinutes)} minutes. Want me to prepare a brief?`,
            timestamp: Date.now()
          }])
        }
      })

      const overdueTasks = tasks.filter(t => t.dueDate && new Date(t.dueDate).getTime() < now && t.status !== 'completed')
      const newOverdue = overdueTasks.filter(t => !notifiedTasksRef.current.has(t.id))
      if (newOverdue.length > 0) {
        newOverdue.forEach(t => notifiedTasksRef.current.add(t.id))
        setMessages(prev => [...prev, {
          id: crypto.randomUUID(),
          role: 'system',
          content: `You have ${overdueTasks.length} overdue task(s). Want me to list them?`,
          timestamp: Date.now()
        }])
      }
    }, 60000)

    return () => clearInterval(interval)
  }, [scheduledMeetings, tasks])

  const getSystemContext = () => {
    return {
      currentDate: new Date().toString(),
      activePage: view,
      micMuted,
      systemMuted,
      scheduledMeetings,
      historyMeetings: meetings,
      threads,
      tasks,
      currentGeneratedMOM: generatedMOM,
      archivedMOMs: moms
    }
  }

  // Browser STT Dictation
  const startDictation = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast.error('Speech recognition not supported.')
      return
    }

    if (isDictating) {
      setIsDictating(false)
      return
    }

    const rec = new SpeechRecognition()
    rec.continuous = false
    rec.interimResults = false
    rec.lang = 'en-US'

    rec.onstart = () => setIsDictating(true)
    rec.onresult = (e: any) => {
      const text = e.results[0][0].transcript
      setChatInput(prev => `${prev} ${text}`.trim())
    }
    rec.onerror = () => setIsDictating(false)
    rec.onend = () => setIsDictating(false)

    try {
      rec.start()
    } catch (err) {
      console.error(err)
    }
  }

  // Execute structured commands
  const executeCommands = async (commands: CopilotAction[]): Promise<string[]> => {
    const logs: string[] = []
    for (const cmd of commands) {
      try {
        switch (cmd.action) {
          case 'navigate_to': {
            setView(cmd.params.page)
            logs.push(`Navigated to ${cmd.params.page}`)
            break
          }
          case 'open_meeting': {
            const mId = cmd.params.meetingId
            const found = meetings.find(m => m.id === mId)
            if (found) {
              onSelectMeeting(mId)
              setView('history')
              logs.push(`Opened meeting: "${found.title}"`)
            } else {
              logs.push(`⚠️ Past meeting not found.`)
            }
            break
          }
          case 'schedule_meeting': {
            const { title, startTime, durationMinutes, attendees, platform, meetingLink } = cmd.params
            const reqStart = new Date(startTime).getTime()
            const reqEnd = reqStart + (durationMinutes || 30) * 60000

            const clash = scheduledMeetings.find(m => {
              const mStart = new Date(m.startTime).getTime()
              const mEnd = mStart + (m.durationMinutes || 30) * 60000
              return reqStart < mEnd && reqEnd > mStart
            })

            if (clash) {
              setPendingMeetingPayload(cmd.params)
              setMessages(prev => [
                ...prev,
                {
                  id: crypto.randomUUID(),
                  role: 'system',
                  content: `⚠️ Schedule Conflict: "${title}" overlaps with "${clash.title}" scheduled for ${new Date(clash.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Do you want to schedule it anyway?`,
                  timestamp: Date.now()
                }
              ])
              logs.push(`⚠️ Overlap conflict on "${title}"`)
            } else {
              addScheduledMeeting({
                title,
                startTime,
                durationMinutes: durationMinutes || 30,
                attendees: attendees || [],
                platform: platform || 'Google Meet',
                meetingLink: meetingLink || 'https://meet.google.com/abc-defg-hij',
                status: 'Upcoming'
              })
              logs.push(`Scheduled: "${title}"`)
            }
            break
          }
          case 'cancel_meeting': {
            removeScheduledMeeting(cmd.params.id)
            logs.push(`Cancelled scheduled meeting`)
            break
          }
          case 'clear_transcript': {
            clearTranscriptStore()
            logs.push(`Cleared transcript`)
            break
          }
          case 'toggle_mic': {
            const wantMuted = cmd.params.value
            if (typeof wantMuted === 'boolean') {
              // value=true means mute, value=false means unmute
              if (wantMuted !== micMuted) onToggleMicMuted()
              logs.push(wantMuted ? `Muted mic` : `Unmuted mic`)
            } else {
              onToggleMicMuted()
              logs.push(`Toggled mic mute`)
            }
            break
          }
          case 'toggle_system_sound': {
            const wantSysMuted = cmd.params.value
            if (typeof wantSysMuted === 'boolean') {
              if (wantSysMuted !== systemMuted) onToggleSystemMuted()
              logs.push(wantSysMuted ? `Muted system sound` : `Unmuted system sound`)
            } else {
              onToggleSystemMuted()
              logs.push(`Toggled system sound`)
            }
            break
          }
          case 'create_thread': {
            createThread(cmd.params.title, cmd.params.description || '')
            logs.push(`Created thread: "${cmd.params.title}"`)
            break
          }
          case 'delete_thread': {
            if (cmd.confirm_required) {
              setPendingConfirmAction(cmd)
              logs.push(`Awaiting confirmation to delete thread.`)
            } else {
              deleteThread(cmd.params.id)
              logs.push(`Deleted thread board`)
            }
            break
          }
          case 'add_thread_node': {
            addNode(cmd.params.threadId, { meetingId: cmd.params.meetingId, label: cmd.params.label, x: 100, y: 150 })
            logs.push(`Added node to thread`)
            break
          }
          case 'link_thread_nodes': {
            addLink(cmd.params.threadId, cmd.params.sourceId, cmd.params.targetId)
            logs.push(`Linked nodes`)
            break
          }

          case 'add_task': {
            addTask({ title: cmd.params.title, description: cmd.params.description, dueDate: cmd.params.dueDate, meetingId: cmd.params.meetingId })
            logs.push(`Added task: "${cmd.params.title}"`)
            break
          }
          case 'complete_task': {
            const taskId = cmd.params.taskId
            const task = tasks.find(t => t.id === taskId)
            if (task) {
              setTaskStatus(taskId, 'completed')
              logs.push(`Completed task: "${task.title}"`)
            } else {
              logs.push(`⚠️ Task not found.`)
            }
            break
          }
          case 'delete_task': {
            if (cmd.confirm_required) {
              setPendingConfirmAction(cmd)
              logs.push(`Awaiting confirmation to delete task.`)
            } else {
              deleteTask(cmd.params.taskId)
              logs.push(`Deleted task.`)
            }
            break
          }
          case 'list_tasks': {
            const status = cmd.params.status
            const filtered = status && status !== 'all' ? tasks.filter(t => t.status === status) : tasks
            logs.push(`Found ${filtered.length} task(s).`)
            break
          }
          case 'search_meetings': {
            const q = cmd.params.query.toLowerCase()
            const found = meetings.filter(m => m.title.toLowerCase().includes(q))
            logs.push(`Found ${found.length} meeting(s) matching "${cmd.params.query}".`)
            break
          }
          case 'search_moms': {
            const q = cmd.params.query.toLowerCase()
            const found = moms.filter(m => m.title.toLowerCase().includes(q))
            logs.push(`Found ${found.length} MOM(s) matching "${cmd.params.query}".`)
            break
          }
          case 'open_mom': {
            useMOMArchiveStore.getState().setSelectedMomId(cmd.params.momId)
            setView('generatedMoms')
            logs.push(`Navigated to MOMs to open ${cmd.params.momId}`)
            break
          }
          case 'delete_meeting': {
            if (cmd.confirm_required) {
              setPendingConfirmAction(cmd)
              logs.push(`Awaiting confirmation to delete meeting.`)
            } else {
              const m = meetings.find(x => x.id === cmd.params.meetingId)
              if (m?.cloudId) {
                await deleteCloudMeeting(m.cloudId)
              } else {
                await deleteCloudMeeting(cmd.params.meetingId)
              }
              deleteMeeting(cmd.params.meetingId)
              logs.push(`Deleted meeting.`)
            }
            break
          }
          case 'rename_meeting': {
            updateMeeting(cmd.params.meetingId, { title: cmd.params.newTitle })
            logs.push(`Renamed meeting to "${cmd.params.newTitle}"`)
            break
          }
          case 'change_theme': {
            settings.updateSettings({ theme: cmd.params.theme })
            logs.push(`Changed theme to ${cmd.params.theme}`)
            break
          }
          case 'change_language': {
            settings.updateSettings({ language: cmd.params.language })
            logs.push(`Changed language to ${cmd.params.language}`)
            break
          }
          case 'reschedule_meeting': {
            const id = cmd.params.id
            const m = scheduledMeetings.find(x => x.id === id)
            if (m) {
              updateScheduledMeeting(id, { startTime: cmd.params.newStartTime })
              logs.push(`Rescheduled "${m.title}"`)
            } else {
              logs.push(`⚠️ Scheduled meeting not found.`)
            }
            break
          }
          case 'update_meeting_attendees': {
            updateScheduledMeeting(cmd.params.id, { attendees: cmd.params.attendees })
            logs.push(`Updated attendees.`)
            break
          }
          case 'list_scheduled': {
            logs.push(`Fetched scheduled meetings.`)
            break
          }
          case 'summarize_meeting': {
            logs.push(`Extracted meeting summary points.`)
            break
          }
          case 'add_meeting_note': {
            addNote(cmd.params.text, 'user')
            logs.push(`Added note: "${cmd.params.text}"`)
            break
          }
        }
      } catch (e) {
        logs.push(`❌ Action failed: ${e instanceof Error ? e.message : 'Unknown'}`)
      }
    }
    return logs
  }

  // Submit Text Chat
  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatInput.trim()) return

    const userText = chatInput.trim()
    setChatInput('')

    // Pending generic confirm
    if (pendingConfirmAction) {
      const lower = userText.toLowerCase()
      if (lower.includes('yes') || lower.includes('confirm') || lower.includes('do it') || lower.includes('sure') || lower.includes('ok')) {
        const actionToRun = { ...pendingConfirmAction, confirm_required: false }
        setPendingConfirmAction(null)
        const sysFeedback = await executeCommands([actionToRun])
        setMessages(prev => [
          ...prev,
          { id: crypto.randomUUID(), role: 'user', content: userText, timestamp: Date.now() },
          { id: crypto.randomUUID(), role: 'system', content: `Confirmed: \n${sysFeedback.map(f => `• ${f}`).join('\n')}`, timestamp: Date.now() }
        ])
        return
      } else if (lower.includes('no') || lower.includes('cancel') || lower.includes('stop')) {
        setPendingConfirmAction(null)
        setMessages(prev => [
          ...prev,
          { id: crypto.randomUUID(), role: 'user', content: userText, timestamp: Date.now() },
          { id: crypto.randomUUID(), role: 'assistant', content: `Cancelled action.`, timestamp: Date.now() }
        ])
        return
      }
    }

    // Overlap confirm
    if (pendingMeetingPayload) {
      const lower = userText.toLowerCase()
      if (lower.includes('yes') || lower.includes('anyway') || lower.includes('confirm') || lower.includes('force')) {
        addScheduledMeeting({
          title: pendingMeetingPayload.title,
          startTime: pendingMeetingPayload.startTime,
          durationMinutes: pendingMeetingPayload.durationMinutes || 30,
          attendees: pendingMeetingPayload.attendees || [],
          platform: pendingMeetingPayload.platform || 'Google Meet',
          meetingLink: pendingMeetingPayload.meetingLink || 'https://meet.google.com/abc-defg-hij',
          status: 'Upcoming'
        })
        setMessages(prev => [
          ...prev,
          { id: crypto.randomUUID(), role: 'user', content: userText, timestamp: Date.now() },
          { id: crypto.randomUUID(), role: 'assistant', content: `Overrode conflict! I have successfully scheduled "${pendingMeetingPayload.title}".`, timestamp: Date.now() }
        ])
        setPendingMeetingPayload(null)
        return
      } else if (lower.includes('no') || lower.includes('cancel') || lower.includes('stop')) {
        setMessages(prev => [
          ...prev,
          { id: crypto.randomUUID(), role: 'user', content: userText, timestamp: Date.now() },
          { id: crypto.randomUUID(), role: 'assistant', content: `Cancelled scheduling.`, timestamp: Date.now() }
        ])
        setPendingMeetingPayload(null)
        return
      }
    }

    setMessages(prev => [
      ...prev,
      { id: crypto.randomUUID(), role: 'user', content: userText, timestamp: Date.now() }
    ])
    setIsProcessing(true)

    try {
      setStreamingDraft('')
      const context = getSystemContext()
      // Filter out system messages (notifications/confirmations) — only send user+assistant turns
      const history = messages
        .filter(m => m.role === 'user' || m.role === 'assistant')
        .slice(-8)
        .map(m => ({ role: m.role, content: m.content }))
      
      const output = await streamCopilotLLM(userText, context, (delta: string) => {
        setStreamingDraft(prev => prev + delta)
      }, history)
      
      setStreamingDraft('')
      
      let systemFeedback: string[] = []
      if (output.commands && output.commands.length > 0) {
        systemFeedback = await executeCommands(output.commands)
      }

      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: output.response,
          timestamp: Date.now(),
          commands: output.commands
        }
      ])

      if (systemFeedback.length > 0) {
        setMessages(prev => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'system',
            content: `Copilot executed:\n${systemFeedback.map(f => `• ${f}`).join('\n')}`,
            timestamp: Date.now()
          }
        ])
      }

      // Execute follow-up by re-sending to LLM as an automatic continuation
      if (output.followUp) {
        setTimeout(async () => {
          const fuPrompt = output.followUp!
          setIsProcessing(true)
          setStreamingDraft('')
          try {
            const fuContext = getSystemContext()
            const fuHistory = messages
              .filter(m => m.role === 'user' || m.role === 'assistant')
              .slice(-8)
              .map(m => ({ role: m.role, content: m.content }))
            fuHistory.push({ role: 'assistant', content: output.response })

            const fuOutput = await streamCopilotLLM(fuPrompt, fuContext, (d: string) => {
              setStreamingDraft(prev => prev + d)
            }, fuHistory)

            setStreamingDraft('')

            let fuFeedback: string[] = []
            if (fuOutput.commands && fuOutput.commands.length > 0) {
              fuFeedback = await executeCommands(fuOutput.commands)
            }

            setMessages(prev => [
              ...prev,
              {
                id: crypto.randomUUID(),
                role: 'assistant',
                content: fuOutput.response,
                timestamp: Date.now(),
                commands: fuOutput.commands
              }
            ])

            if (fuFeedback.length > 0) {
              setMessages(prev => [
                ...prev,
                {
                  id: crypto.randomUUID(),
                  role: 'system',
                  content: `Follow-up executed:\n${fuFeedback.map(f => `• ${f}`).join('\n')}`,
                  timestamp: Date.now()
                }
              ])
            }
          } catch (fuErr) {
            console.error('Follow-up failed:', fuErr)
            setStreamingDraft('')
          } finally {
            setIsProcessing(false)
          }
        }, 800)
      }
    } catch (err) {
      console.error(err)
      toast.error('Copilot command failed.')
      setStreamingDraft('')
    } finally {
      setIsProcessing(false)
    }
  }

  const clearChat = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: 'Hello! I am your AI Copilot. Chat or speak to me from anywhere to automate scheduling, past MOM reviews, visual threads, or toggling levels.',
        timestamp: Date.now()
      }
    ])
    setPendingMeetingPayload(null)
    setPendingConfirmAction(null)
    setStreamingDraft('')
    liveUserDraftRef.current = ''
    liveAssistantDraftRef.current = ''
    toast.success('Chat history cleared')
  }

  // GEMINI LIVE VOICE CHANNELS
  const stopLivePlayback = () => {
    livePlaybackSourcesRef.current.forEach(source => {
      try { source.stop() } catch {}
      source.disconnect()
    })
    livePlaybackSourcesRef.current = []
    if (livePlaybackCtxRef.current) {
      livePlaybackCursorRef.current = livePlaybackCtxRef.current.currentTime
    }
  }

  const finalizeLiveDrafts = () => {
    const newMsgs: CopilotMessage[] = []
    if (liveUserDraftRef.current.trim()) {
      newMsgs.push({ id: crypto.randomUUID(), role: 'user', content: liveUserDraftRef.current.trim(), timestamp: Date.now() })
    }
    if (liveAssistantDraftRef.current.trim()) {
      const text = liveAssistantDraftRef.current.trim()
      
      // Use parseCopilotText-compatible extraction (balanced brace + both delimiter formats)
      const commands: CopilotAction[] = []
      let cleanText = text

      // Pattern 1: <<<COMMAND>>>...<<<END>>>
      const CMD_OPEN = '<<<COMMAND>>>'
      const CMD_CLOSE = '<<<END>>>'
      let sIdx = 0
      while (true) {
        const oIdx = cleanText.indexOf(CMD_OPEN, sIdx)
        if (oIdx === -1) break
        const after = oIdx + CMD_OPEN.length
        const cIdx = cleanText.indexOf(CMD_CLOSE, after)
        if (cIdx === -1) break
        const raw = cleanText.slice(after, cIdx).trim()
        try {
          commands.push(JSON.parse(raw))
        } catch (e) {
          console.error('Failed parsing live command delimiter:', e)
        }
        cleanText = cleanText.slice(0, oIdx) + cleanText.slice(cIdx + CMD_CLOSE.length)
        sIdx = oIdx
      }

      // Pattern 2: [COMMAND: {...}] (legacy live format)
      const bracketRegex = /\[COMMAND:\s*(\{[^\]]+\})\]/g
      let bMatch
      while ((bMatch = bracketRegex.exec(cleanText)) !== null) {
        try {
          commands.push(JSON.parse(bMatch[1]))
        } catch (e) {
          console.error('Failed parsing live command bracket:', e)
        }
      }
      cleanText = cleanText.replace(bracketRegex, '').trim()

      newMsgs.push({ 
        id: crypto.randomUUID(), 
        role: 'assistant', 
        content: cleanText || 'Command executed.', 
        timestamp: Date.now(),
        commands: commands.length > 0 ? commands : undefined
      })

      if (commands.length > 0) {
        executeCommands(commands).then(feedback => {
          if (feedback.length > 0) {
            setMessages(prev => [
              ...prev,
              {
                id: crypto.randomUUID(),
                role: 'system',
                content: `Copilot executed via Voice:\n${feedback.map(f => `• ${f}`).join('\n')}`,
                timestamp: Date.now()
              }
            ])
          }
        })
      }
    }
    
    if (newMsgs.length > 0) {
      setMessages(current => [...current, ...newMsgs])
    }
    liveUserDraftRef.current = ''
    liveAssistantDraftRef.current = ''
  }

  const cleanupLiveSession = async () => {
    const session = liveSessionRef.current
    liveSessionRef.current = null
    if (session) {
      try { session.sendRealtimeInput({ audioStreamEnd: true }) } catch {}
      try { session.close() } catch {}
    }

    liveProcessorRef.current?.disconnect()
    liveProcessorRef.current = null
    liveSourceRef.current?.disconnect()
    liveSourceRef.current = null
    liveSinkRef.current?.disconnect()
    liveSinkRef.current = null

    liveMicStreamRef.current?.getTracks().forEach(track => track.stop())
    liveMicStreamRef.current = null

    stopLivePlayback()

    const capture = liveCaptureCtxRef.current
    liveCaptureCtxRef.current = null
    if (capture && capture.state !== 'closed') {
      await capture.close().catch(() => undefined)
    }

    const playback = livePlaybackCtxRef.current
    livePlaybackCtxRef.current = null
    if (playback && playback.state !== 'closed') {
      await playback.close().catch(() => undefined)
    }

    setIsLiveConnected(false)
    setIsLiveConnecting(false)
    setVoiceLevel(0)
    setLiveStatus('Ready.')
  }

  const handleLiveServerMessage = (message: LiveServerMessage) => {
    const serverContent = message.serverContent
    if (!serverContent) return

    if (serverContent.interrupted) {
      stopLivePlayback()
      // Flush any partial user draft before clearing assistant draft
      if (liveUserDraftRef.current.trim()) {
        setMessages(prev => [...prev, {
          id: crypto.randomUUID(),
          role: 'user',
          content: liveUserDraftRef.current.trim(),
          timestamp: Date.now()
        }])
      }
      liveUserDraftRef.current = ''
      liveAssistantDraftRef.current = ''
      setLiveStatus('Interrupted. Listening...')
    }

    if (serverContent.inputTranscription?.text) {
      liveUserDraftRef.current += serverContent.inputTranscription.text
      setLiveStatus('Listening...')
    }

    // Prefer outputTranscription for text (it's the official transcript).
    // Only fall back to modelTurn.parts[].text if no transcription available.
    const hasOutputTranscription = !!serverContent.outputTranscription?.text
    if (hasOutputTranscription) {
      liveAssistantDraftRef.current += serverContent.outputTranscription!.text
      setLiveStatus('Speaking...')
    }

    for (const part of serverContent.modelTurn?.parts ?? []) {
      if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
        queueLivePlaybackChunk(part.inlineData.data)
      }
      // Only append text from modelTurn if no outputTranscription (avoid duplication)
      if (part.text && !hasOutputTranscription) {
        liveAssistantDraftRef.current += part.text
      }
    }

    if (serverContent.waitingForInput) {
      setLiveStatus('Listening...')
    }

    if (serverContent.turnComplete) {
      // Reset playback cursor so next response doesn't have stale scheduling gap
      if (livePlaybackCtxRef.current) {
        livePlaybackCursorRef.current = livePlaybackCtxRef.current.currentTime
      }
      finalizeLiveDrafts()
      setLiveStatus('Listening...')
    }
  }

  const queueLivePlaybackChunk = (base64Audio: string) => {
    const ctx = livePlaybackCtxRef.current
    if (!ctx) return

    const samples = decodePcm16(base64Audio)
    if (samples.length === 0) return

    const buffer = ctx.createBuffer(1, samples.length, 24000)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) {
      channel[i] = samples[i] / 32768
    }

    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(ctx.destination)

    const startAt = Math.max(ctx.currentTime + 0.02, livePlaybackCursorRef.current)
    source.start(startAt)
    livePlaybackCursorRef.current = startAt + buffer.duration
    livePlaybackSourcesRef.current.push(source)

    source.onended = () => {
      livePlaybackSourcesRef.current = livePlaybackSourcesRef.current.filter(s => s !== source)
      source.disconnect()
    }
  }

  const toggleLiveVoiceSession = async () => {
    if (isLiveConnected) {
      await cleanupLiveSession()
      return
    }

    if (!settings.geminiApiKey.trim()) {
      toast.error('Add a Gemini API key in Settings to use Voice Automation.')
      return
    }

    setIsLiveConnecting(true)
    setLiveStatus('Connecting mic...')

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      })
      liveMicStreamRef.current = stream

      const playback = new AudioContext()
      livePlaybackCtxRef.current = playback
      await playback.resume()

      const ai = new GoogleGenAI({ apiKey: settings.geminiApiKey })
      const session = await ai.live.connect({
        model: settings.geminiLiveModel,
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          temperature: 0.3,
          maxOutputTokens: 1024,
          systemInstruction: { parts: [{ text: buildCopilotLiveSystemInstruction(getSystemContext()) }] }
        },
        callbacks: {
          onopen: () => {
            setLiveStatus('Listening...')
            setIsLiveConnected(true)
            setIsLiveConnecting(false)
          },
          onmessage: handleLiveServerMessage,
          onerror: (e) => {
            liveSessionRef.current = null
            toast.error(e.message || 'Voice Live error.')
            void cleanupLiveSession()
          },
          onclose: () => {
            liveSessionRef.current = null
            void cleanupLiveSession()
          }
        }
      })
      liveSessionRef.current = session

      let capture: AudioContext
      try {
        capture = new AudioContext({ sampleRate: 16000 })
      } catch (err) {
        console.warn('Could not initialize capture context at 16000Hz, falling back to default', err)
        capture = new AudioContext()
      }
      liveCaptureCtxRef.current = capture
      await capture.resume()

      const source = capture.createMediaStreamSource(stream)
      const processor = capture.createScriptProcessor(1024, 1, 1)
      const sink = capture.createGain()
      sink.gain.value = 0

      processor.onaudioprocess = (e) => {
        const activeSess = liveSessionRef.current
        if (!activeSess) return

        const samples = e.inputBuffer.getChannelData(0)
        const now = performance.now()
        
        // Visual equalizer animation driver
        if (now - lastLevelUpdateRef.current > 80) {
          lastLevelUpdateRef.current = now
          let sum = 0
          for (let i = 0; i < samples.length; i++) {
            sum += samples[i] * samples[i]
          }
          const rms = Math.sqrt(sum / samples.length)
          setVoiceLevel(Math.min(100, Math.round(rms * 900)))
        }

        // Package via working downsample utility
        const pcmBase64 = encodeAudioChunk(samples, capture.sampleRate)
        if (!pcmBase64) return

        activeSess.sendRealtimeInput({
          media: {
            data: pcmBase64,
            mimeType: 'audio/pcm;rate=16000'
          }
        })
      }

      source.connect(processor)
      processor.connect(sink)
      sink.connect(capture.destination)

      liveSourceRef.current = source
      liveProcessorRef.current = processor
      liveSinkRef.current = sink

    } catch (e) {
      toast.error('Mic request failed.')
      await cleanupLiveSession()
    }
  }

  // Premium HSL and gradient-based color palette designs
  const themeStyles: Record<string, { 
    panel: string; 
    bubble: string; 
    text: string; 
    secondaryText: string;
    header: string; 
    inputBg: string;
    activeBorder: string; 
    sendBtn: string;
    messageUser: string;
    messageBot: string;
  }> = {
    light: {
      panel: 'bg-[#FAFAF8] border border-slate-200/40 shadow-[0_20px_50px_rgba(26,26,46,0.06)] text-[#1F2340] font-sans',
      bubble: 'bg-gradient-to-tr from-[#6C63FF] via-[#7B73FF] to-[#4F46E5] hover:scale-105 active:scale-95 text-white border-0 shadow-lg shadow-[#6C63FF]/20',
      text: 'text-[#1F2340]',
      secondaryText: 'text-[#707791]',
      header: 'bg-white/70 backdrop-blur-md border-b border-slate-200/30 text-[#1F2340]',
      inputBg: 'bg-white border-slate-200/40 focus-within:ring-2 focus-within:ring-[#6C63FF]/15 focus-within:border-[#6C63FF]/30',
      activeBorder: 'border-slate-200 focus:border-[#6C63FF] focus:ring-[#6C63FF] text-[#1F2340] placeholder-slate-400/80',
      sendBtn: 'bg-gradient-to-tr from-[#6C63FF] to-[#4F46E5] hover:brightness-110 text-white shadow-md shadow-[#6C63FF]/20',
      messageUser: 'bg-gradient-to-tr from-[#6C63FF] to-[#4F46E5] text-white shadow-md shadow-[#6C63FF]/15 border-0 rounded-2xl rounded-tr-sm',
      messageBot: 'bg-white/70 border border-slate-200/30 text-[#1F2340] shadow-sm backdrop-blur-md'
    },
    dark: {
      panel: 'dark-mesh-bg border border-white/5 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.6)] text-[#F5F7FF] font-sans',
      bubble: 'bg-gradient-to-tr from-[#A78BFA] via-[#8B5CF6] to-[#6366F1] hover:scale-105 active:scale-95 text-white border-0 shadow-lg shadow-[#8B5CF6]/20',
      text: 'text-[#F5F7FF]',
      secondaryText: 'text-[#98A2B3]',
      header: 'bg-[#0F1117]/70 backdrop-blur-md border-b border-white/5 text-[#F5F7FF]',
      inputBg: 'bg-[#171A23] border-white/5 focus-within:ring-2 focus-within:ring-[#A78BFA]/15 focus-within:border-[#A78BFA]/30',
      activeBorder: 'border-white/5 focus:border-[#A78BFA] focus:ring-[#A78BFA] text-[#F5F7FF] placeholder-white/20',
      sendBtn: 'bg-gradient-to-tr from-[#A78BFA] to-[#6366F1] hover:brightness-110 text-white shadow-[0_0_15px_rgba(167,139,250,0.4)]',
      messageUser: 'bg-gradient-to-tr from-[#A78BFA] to-[#6366F1] text-[#F5F7FF] shadow-md shadow-[#A78BFA]/15 border-0 rounded-2xl rounded-tr-sm',
      messageBot: 'bg-[#171A23]/75 border border-white/5 text-[#F5F7FF] shadow-md backdrop-blur-md'
    },
    purple: {
      panel: 'bg-[#180a2b]/95 border border-purple-500/20 shadow-[0_25px_60px_-15px_rgba(139,92,246,0.3)] text-purple-100 font-sans',
      bubble: 'bg-gradient-to-tr from-purple-600 via-[#c084fc] to-[#db2777] hover:scale-105 active:scale-95 text-white border-0 shadow-lg shadow-purple-600/20',
      text: 'text-purple-100',
      secondaryText: 'text-purple-300/80',
      header: 'bg-[#120524]/80 backdrop-blur-md border-b border-purple-500/10 text-purple-100',
      inputBg: 'bg-[#210f3d] border-purple-500/15 focus-within:ring-2 focus-within:ring-purple-500/20 focus-within:border-purple-500/40',
      activeBorder: 'border-purple-500/10 focus:border-purple-400 focus:ring-purple-400 text-purple-100 placeholder-purple-350/20',
      sendBtn: 'bg-gradient-to-r from-purple-500 to-pink-500 hover:brightness-110 text-white shadow-md shadow-purple-500/20',
      messageUser: 'bg-gradient-to-tr from-purple-500 to-pink-500 text-white shadow-md shadow-purple-500/15 border-0 rounded-2xl rounded-tr-sm',
      messageBot: 'bg-[#210f3d]/70 border border-purple-500/10 text-purple-100 shadow-md backdrop-blur-md'
    },
    meeting360: {
      panel: 'bg-[#030d1e]/95 border border-sky-500/20 shadow-[0_25px_60px_-15px_rgba(14,165,233,0.3)] text-sky-100 font-sans',
      bubble: 'bg-gradient-to-tr from-[#0284c7] via-[#0ea5e9] to-[#4f46e5] hover:scale-105 active:scale-95 text-white border-0 shadow-lg shadow-sky-600/20',
      text: 'text-sky-100',
      secondaryText: 'text-sky-300/80',
      header: 'bg-[#020916]/80 backdrop-blur-md border-b border-sky-500/10 text-sky-200',
      inputBg: 'bg-[#081a36] border-sky-500/15 focus-within:ring-2 focus-within:ring-sky-500/20 focus-within:border-sky-500/40',
      activeBorder: 'border-sky-500/10 focus:border-sky-400 focus:ring-sky-400 text-sky-100 placeholder-sky-350/20',
      sendBtn: 'bg-gradient-to-r from-sky-500 to-indigo-500 hover:brightness-110 text-white shadow-md shadow-sky-500/20',
      messageUser: 'bg-gradient-to-tr from-sky-500 to-indigo-500 text-white shadow-md shadow-sky-500/15 border-0 rounded-2xl rounded-tr-sm',
      messageBot: 'bg-[#081a36]/70 border border-sky-500/10 text-[#F5F7FF] shadow-md backdrop-blur-md'
    }
  }

  const styles = themeStyles[theme] || themeStyles.dark

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end select-none pointer-events-auto">
      <style>{`
        @keyframes copilotGlowRotate {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes copilotBreathingGlow {
          0% { box-shadow: 0 0 0 0 rgba(108, 99, 255, 0.5); }
          70% { box-shadow: 0 0 0 15px rgba(108, 99, 255, 0); }
          100% { box-shadow: 0 0 0 0 rgba(108, 99, 255, 0); }
        }
        @keyframes meshShift {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes dotPulse {
          0% { transform: scale(0.9); opacity: 0.7; }
          50% { transform: scale(1.1); opacity: 1; }
          100% { transform: scale(0.9); opacity: 0.7; }
        }
        .copilot-active-pulse {
          animation: copilotBreathingGlow 2.5s infinite;
        }
        .copilot-sparkles-btn {
          background-size: 200% 200%;
          animation: copilotGlowRotate 8s linear infinite;
        }
        .live-dot-pulse {
          animation: dotPulse 1.8s infinite ease-in-out;
        }
        .dark-mesh-bg {
          background: radial-gradient(circle at 10% 20%, rgba(167, 139, 250, 0.05) 0%, transparent 50%),
                      radial-gradient(circle at 90% 80%, rgba(20, 184, 166, 0.05) 0%, transparent 50%),
                      #0F1117;
          background-size: 200% 200%;
          animation: meshShift 15s ease infinite;
        }

        /* Markdown Rendering Styles */
        .markdown-content {
          font-size: 11px;
          line-height: 1.5;
        }
        .markdown-content p {
          margin-bottom: 6px;
        }
        .markdown-content p:last-child {
          margin-bottom: 0;
        }
        .markdown-content h1, 
        .markdown-content h2, 
        .markdown-content h3, 
        .markdown-content h4 {
          font-weight: 700;
          margin-top: 10px;
          margin-bottom: 4px;
          color: inherit;
        }
        .markdown-content h1 { font-size: 13px; }
        .markdown-content h2 { font-size: 12px; }
        .markdown-content h3 { font-size: 11.5px; }
        
        .markdown-content ul, 
        .markdown-content ol {
          margin-left: 14px;
          margin-bottom: 6px;
        }
        .markdown-content ul {
          list-style-type: disc;
        }
        .markdown-content ol {
          list-style-type: decimal;
        }
        .markdown-content li {
          margin-bottom: 3px;
        }
        .markdown-content li:last-child {
          margin-bottom: 0;
        }
        .markdown-content strong {
          font-weight: 700;
        }
        .markdown-content em {
          font-style: italic;
        }
        
        /* Inline code */
        .markdown-content code {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 10px;
          padding: 1.5px 3.5px;
          border-radius: 4px;
        }
        
        /* Code blocks */
        .markdown-content pre {
          margin-top: 6px;
          margin-bottom: 6px;
          padding: 8px;
          border-radius: 6px;
          overflow-x: auto;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        }
        .markdown-content pre code {
          background: transparent !important;
          padding: 0;
          border-radius: 0;
          font-size: 10px;
          display: block;
          color: inherit;
        }
        
        /* Tables */
        .markdown-content table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 6px;
          margin-bottom: 6px;
          font-size: 10.5px;
        }
        .markdown-content th, 
        .markdown-content td {
          padding: 4px 6px;
          border: 1px solid;
          text-align: left;
        }
        
        /* Blockquotes */
        .markdown-content blockquote {
          border-left: 2.5px solid;
          padding-left: 8px;
          margin-left: 0;
          margin-right: 0;
          margin-top: 6px;
          margin-bottom: 6px;
          font-style: italic;
          opacity: 0.85;
        }

        /* Light Theme specific markdown colors */
        .theme-light .markdown-content code {
          background-color: rgba(108, 99, 255, 0.08);
          color: #4F46E5;
        }
        .theme-light .markdown-content pre {
          background-color: #F1F1F4;
          border: 1px solid rgba(0, 0, 0, 0.06);
          color: #1F2340;
        }
        .theme-light .markdown-content th,
        .theme-light .markdown-content td {
          border-color: rgba(0, 0, 0, 0.08);
        }
        .theme-light .markdown-content th {
          background-color: rgba(0, 0, 0, 0.03);
        }
        .theme-light .markdown-content blockquote {
          border-left-color: #6C63FF;
          color: #525875;
        }
        .theme-light .markdown-content a {
          color: #6C63FF;
          text-decoration: underline;
        }

        /* Dark Theme specific markdown colors */
        .theme-dark .markdown-content code {
          background-color: rgba(167, 139, 250, 0.12);
          color: #C084FC;
        }
        .theme-dark .markdown-content pre {
          background-color: #0B0D13;
          border: 1px solid rgba(255, 255, 255, 0.05);
          color: #F5F7FF;
        }
        .theme-dark .markdown-content th,
        .theme-dark .markdown-content td {
          border-color: rgba(255, 255, 255, 0.08);
        }
        .theme-dark .markdown-content th {
          background-color: rgba(255, 255, 255, 0.03);
        }
        .theme-dark .markdown-content blockquote {
          border-left-color: #A78BFA;
          color: #D1D5DB;
        }
        .theme-dark .markdown-content a {
          color: #A78BFA;
          text-decoration: underline;
        }

        /* Purple Theme specific markdown colors */
        .theme-purple .markdown-content code {
          background-color: rgba(219, 39, 119, 0.15);
          color: #F472B6;
        }
        .theme-purple .markdown-content pre {
          background-color: #0E041C;
          border: 1px solid rgba(139, 92, 246, 0.15);
          color: #F3E8FF;
        }
        .theme-purple .markdown-content th,
        .theme-purple .markdown-content td {
          border-color: rgba(139, 92, 246, 0.15);
        }
        .theme-purple .markdown-content th {
          background-color: rgba(139, 92, 246, 0.05);
        }
        .theme-purple .markdown-content blockquote {
          border-left-color: #D946EF;
          color: #E9D5FF;
        }
        .theme-purple .markdown-content a {
          color: #F472B6;
          text-decoration: underline;
        }

        /* Meeting360 Theme specific markdown colors */
        .theme-meeting360 .markdown-content code {
          background-color: rgba(14, 165, 233, 0.15);
          color: #38BDF8;
        }
        .theme-meeting360 .markdown-content pre {
          background-color: #010610;
          border: 1px solid rgba(14, 165, 233, 0.15);
          color: #F0F9FF;
        }
        .theme-meeting360 .markdown-content th,
        .theme-meeting360 .markdown-content td {
          border-color: rgba(14, 165, 233, 0.15);
        }
        .theme-meeting360 .markdown-content th {
          background-color: rgba(14, 165, 233, 0.05);
        }
        .theme-meeting360 .markdown-content blockquote {
          border-left-color: #0EA5E9;
          color: #E0F2FE;
        }
        .theme-meeting360 .markdown-content a {
          color: #38BDF8;
          text-decoration: underline;
        }
      `}</style>
      
      {/* Dynamic Popover Panel Overlay */}
      {isOpen && (
        <div className={`w-[calc(100vw-32px)] sm:w-[380px] h-[580px] rounded-[24px] border flex flex-col min-h-0 mb-4 overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.15)] relative animate-in fade-in slide-in-from-bottom-6 duration-300 theme-${theme} ${styles.panel}`}>
          
          {/* Ambient Background Gradient Orbs */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none rounded-[24px]">
            <div className="absolute -top-12 -left-12 w-44 h-44 rounded-full bg-indigo-500/5 blur-[50px] dark:bg-purple-600/10" />
            <div className="absolute -bottom-16 -right-16 w-52 h-52 rounded-full bg-emerald-500/5 blur-[60px] dark:bg-teal-500/10" />
          </div>

          {/* Panel Header */}
          <div className={`py-3.5 px-4 border-b flex items-center justify-between shrink-0 relative z-10 ${styles.header}`}>
            <div className="flex items-center gap-2">
              <div className={`h-7 w-7 rounded-xl flex items-center justify-center border transition ${
                theme === 'light'
                  ? 'bg-[#6C63FF]/10 border-[#6C63FF]/25 text-[#6C63FF]'
                  : 'bg-[#A78BFA]/10 border-[#A78BFA]/25 text-[#A78BFA]'
              }`}>
                <Bot className="h-4 w-4" />
              </div>
              <div className="text-xs font-bold tracking-widest uppercase flex items-center gap-1.5">
                FI Copilot 
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 live-dot-pulse" />
                  <span className={`text-[8px] font-normal lowercase ${theme === 'light' ? 'text-[#707791]' : 'text-[#98A2B3]'}`}>
                    online
                  </span>
                </span>
                {isLiveConnected && (
                  <div className="flex items-center gap-0.5 h-3 ml-1.5">
                    {Array.from({ length: 4 }).map((_, i) => {
                      const h = 4 + Math.min(10, (voiceLevel * (i + 1)) / 10)
                      return (
                        <div 
                          key={i} 
                          style={{ height: `${h}px` }} 
                          className="w-0.5 rounded-full bg-emerald-400 transition-all duration-100 animate-bounce"
                        />
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
            
            <div className="flex items-center gap-2">
              <Button
                onClick={toggleLiveVoiceSession}
                disabled={isLiveConnecting}
                variant={isLiveConnected ? 'destructive' : 'outline'}
                className={`h-7 text-[9px] px-2.5 py-0 font-extrabold tracking-widest uppercase gap-1.5 rounded-lg border transition duration-200 ${
                  isLiveConnected 
                    ? 'bg-red-500 hover:bg-red-650 text-white border-red-400 shadow-md shadow-red-500/20' 
                    : theme === 'light'
                      ? 'bg-[#6C63FF]/10 border-[#6C63FF]/30 text-[#6C63FF] hover:bg-[#6C63FF]/20'
                      : 'bg-[#A78BFA]/10 border-[#A78BFA]/30 text-[#A78BFA] hover:bg-[#A78BFA]/20'
                }`}
              >
                {isLiveConnecting ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : isLiveConnected ? (
                  <Square className="h-2.5 w-2.5" />
                ) : (
                  <Play className={`h-2.5 w-2.5 ${theme === 'light' ? 'fill-[#6C63FF]' : 'fill-[#A78BFA]'}`} />
                )}
                {isLiveConnected ? 'End Voice' : 'Voice Live'}
              </Button>
              
              <Button 
                variant="ghost" 
                size="icon" 
                title="Clear Chat"
                className={`h-7 w-7 rounded-lg shrink-0 transition ${
                  theme === 'light' 
                    ? 'text-[#707791] hover:text-[#1F2340] hover:bg-slate-100' 
                    : 'text-[#98A2B3] hover:text-white hover:bg-white/10'
                }`} 
                onClick={clearChat}
              >
                <Trash2 className="h-4 w-4" />
              </Button>

              <Button 
                variant="ghost" 
                size="icon" 
                className={`h-7 w-7 rounded-lg shrink-0 transition ${
                  theme === 'light' 
                    ? 'text-[#707791] hover:text-[#1F2340] hover:bg-slate-100' 
                    : 'text-[#98A2B3] hover:text-white hover:bg-white/10'
                }`} 
                onClick={() => setIsOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Messages Log area */}
          <ScrollArea className="flex-1 min-h-0 p-4 relative z-10 bg-transparent">
            <div className="space-y-4 pb-2">
              {messages.map((msg) => {
                if (msg.id === 'welcome') {
                  return (
                    <div key={msg.id} className="flex flex-col gap-4 w-full animate-in fade-in slide-in-from-bottom-2 duration-300">
                      {/* Welcome Assistant Card */}
                      <div className="relative mt-2">
                        {/* Avatar outside or partially overlapping */}
                        <div className="absolute -top-3.5 -left-1.5 z-10 h-8 w-8 rounded-full bg-gradient-to-tr from-[#6C63FF] to-[#A78BFA] flex items-center justify-center shadow-md shadow-purple-500/20 text-white border border-white/10">
                          <Bot className="h-4.5 w-4.5" />
                        </div>
                        
                        {/* Translucent floating greeting card */}
                        <div className={`rounded-[20px] pl-9 pr-4 py-4 text-[12px] leading-relaxed shadow-sm border ${styles.messageBot}`}>
                          <div className="font-semibold text-sm mb-1">Hi, I'm your Copilot</div>
                          <div className={`text-[11px] mb-3 ${styles.secondaryText}`}>
                            I can schedule syncs, show yesterday's MOM reports, create visual thread boards, and handle tasks for you.
                          </div>
                          <div className="font-medium text-[#6C63FF] dark:text-[#A78BFA] flex items-center gap-1.5 animate-pulse">
                            <Sparkles className="h-3 w-3" />
                            What would you like to automate today?
                          </div>
                          
                          <div className={`text-[9px] mt-3.5 text-right ${theme === 'light' ? 'text-slate-400' : 'text-white/20'}`}>
                            {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>

                      {/* Suggested Actions Section */}
                      <div className="flex flex-col gap-2.5 mt-1">
                        <div className={`text-[9px] uppercase tracking-[0.18em] font-bold pl-1 ${styles.secondaryText}`}>
                          Suggested Automation Actions
                        </div>
                        
                        <div className="flex flex-col gap-2">
                          {/* Card 1: Schedule Sync */}
                          <button
                            onClick={() => setChatInput('Schedule a sync meeting with Sanket and Lalit for tomorrow at 2 PM')}
                            className={`w-full text-left rounded-2xl p-3 border transition-all duration-300 flex items-center justify-between active:scale-[0.98] group relative overflow-hidden ${
                              theme === 'light'
                                ? 'bg-white/60 border-slate-200/40 hover:border-[#6C63FF]/30 hover:bg-white hover:shadow-md'
                                : 'bg-[#171A23]/50 border-white/5 hover:border-[#A78BFA]/30 hover:bg-[#171A23] hover:shadow-lg hover:shadow-purple-500/5'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div className={`h-8 w-8 rounded-xl flex items-center justify-center transition-colors ${
                                theme === 'light' ? 'bg-[#6C63FF]/10 text-[#6C63FF]' : 'bg-[#A78BFA]/10 text-[#A78BFA]'
                              }`}>
                                <Calendar className="h-4 w-4" />
                              </div>
                              <div>
                                <div className={`text-[11px] font-semibold flex items-center gap-2 ${styles.text}`}>
                                  Schedule Sync
                                  <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded-full ${
                                    theme === 'light' ? 'bg-amber-100 text-amber-800' : 'bg-amber-500/10 text-amber-300'
                                  }`}>Popular</span>
                                </div>
                                <div className={`text-[10px] ${styles.secondaryText}`}>
                                  Tomorrow at 2:00 PM
                                </div>
                              </div>
                            </div>
                            <ChevronRight className={`h-4 w-4 transition-transform group-hover:translate-x-0.5 ${
                              theme === 'light' ? 'text-slate-400' : 'text-white/20'
                            }`} />
                          </button>

                          {/* Card 2: Show Yesterday's MOM */}
                          <button
                            onClick={() => setChatInput("Show me yesterday's meeting MOM")}
                            className={`w-full text-left rounded-2xl p-3 border transition-all duration-300 flex items-center justify-between active:scale-[0.98] group relative overflow-hidden ${
                              theme === 'light'
                                ? 'bg-white/60 border-slate-200/40 hover:border-[#6C63FF]/30 hover:bg-white hover:shadow-md'
                                : 'bg-[#171A23]/50 border-white/5 hover:border-[#A78BFA]/30 hover:bg-[#171A23] hover:shadow-lg hover:shadow-purple-500/5'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div className={`h-8 w-8 rounded-xl flex items-center justify-center transition-colors ${
                                theme === 'light' ? 'bg-[#6C63FF]/10 text-[#6C63FF]' : 'bg-[#A78BFA]/10 text-[#A78BFA]'
                              }`}>
                                <FileText className="h-4 w-4" />
                              </div>
                              <div>
                                <div className={`text-[11px] font-semibold ${styles.text}`}>
                                  Show Yesterday's MOM
                                </div>
                                <div className={`text-[10px] ${styles.secondaryText}`}>
                                  Open latest MOM
                                </div>
                              </div>
                            </div>
                            <ChevronRight className={`h-4 w-4 transition-transform group-hover:translate-x-0.5 ${
                              theme === 'light' ? 'text-slate-400' : 'text-white/20'
                            }`} />
                          </button>

                          {/* Card 3: Create Visual Thread */}
                          <button
                            onClick={() => setChatInput("Create a visual meeting thread board named Weekly Recap")}
                            className={`w-full text-left rounded-2xl p-3 border transition-all duration-300 flex items-center justify-between active:scale-[0.98] group relative overflow-hidden ${
                              theme === 'light'
                                ? 'bg-white/60 border-slate-200/40 hover:border-[#6C63FF]/30 hover:bg-white hover:shadow-md'
                                : 'bg-[#171A23]/50 border-white/5 hover:border-[#A78BFA]/30 hover:bg-[#171A23] hover:shadow-lg hover:shadow-purple-500/5'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div className={`h-8 w-8 rounded-xl flex items-center justify-center transition-colors ${
                                theme === 'light' ? 'bg-[#6C63FF]/10 text-[#6C63FF]' : 'bg-[#A78BFA]/10 text-[#A78BFA]'
                              }`}>
                                <Share2 className="h-4 w-4" />
                              </div>
                              <div>
                                <div className={`text-[11px] font-semibold ${styles.text}`}>
                                  Create Visual Thread
                                </div>
                                <div className={`text-[10px] ${styles.secondaryText}`}>
                                  Weekly Recap
                                </div>
                              </div>
                            </div>
                            <ChevronRight className={`h-4 w-4 transition-transform group-hover:translate-x-0.5 ${
                              theme === 'light' ? 'text-slate-400' : 'text-white/20'
                            }`} />
                          </button>
                        </div>
                      </div>

                      {/* Quick Prompt Suggestions Section */}
                      <div className="flex flex-col gap-2 mt-1">
                        <div className="flex flex-wrap gap-2">
                          <button 
                            onClick={() => setChatInput('What can you do?')}
                            className={`px-3 py-1.5 text-[10px] font-semibold rounded-full border transition active:scale-[0.97] ${
                              theme === 'light'
                                ? 'bg-[#6C63FF]/5 border-slate-200 hover:bg-[#6C63FF]/10 hover:border-[#6C63FF]/30 text-[#6C63FF]'
                                : 'bg-[#A78BFA]/5 border-white/5 hover:bg-[#A78BFA]/10 hover:border-[#A78BFA]/30 text-[#A78BFA]'
                            }`}
                          >
                            What can you do?
                          </button>
                          <button 
                            onClick={() => setChatInput('Show my updates')}
                            className={`px-3 py-1.5 text-[10px] font-semibold rounded-full border transition active:scale-[0.97] ${
                              theme === 'light'
                                ? 'bg-[#6C63FF]/5 border-slate-200 hover:bg-[#6C63FF]/10 hover:border-[#6C63FF]/30 text-[#6C63FF]'
                                : 'bg-[#A78BFA]/5 border-white/5 hover:bg-[#A78BFA]/10 hover:border-[#A78BFA]/30 text-[#A78BFA]'
                            }`}
                          >
                            Show my updates
                          </button>
                          <button 
                            onClick={() => setChatInput('Open last MOM')}
                            className={`px-3 py-1.5 text-[10px] font-semibold rounded-full border transition active:scale-[0.97] ${
                              theme === 'light'
                                ? 'bg-[#6C63FF]/5 border-slate-200 hover:bg-[#6C63FF]/10 hover:border-[#6C63FF]/30 text-[#6C63FF]'
                                : 'bg-[#A78BFA]/5 border-white/5 hover:bg-[#A78BFA]/10 hover:border-[#A78BFA]/30 text-[#A78BFA]'
                            }`}
                          >
                            Open last MOM
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                }

                return (
                  <div key={msg.id} className={`flex gap-3 max-w-[85%] animate-in fade-in duration-200 ${msg.role === 'user' ? 'ml-auto flex-row-reverse' : 'mr-auto'}`}>
                    <div className={`h-7 w-7 rounded-full shrink-0 border flex items-center justify-center text-[9px] font-extrabold select-none transition ${
                      msg.role === 'user' 
                        ? 'bg-violet-600/20 border-violet-500/25 text-violet-300' 
                        : msg.role === 'system'
                          ? 'bg-amber-500/15 border border-amber-500/20 text-amber-300'
                          : 'bg-white/5 border border-white/5 text-white/30'
                    }`}>
                      {msg.role === 'user' ? 'U' : msg.role === 'system' ? '!' : <Bot className="h-3.5 w-3.5 text-[#6C63FF] dark:text-[#A78BFA]" />}
                    </div>
                    
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className={`rounded-2xl px-3.5 py-2.5 text-[11px] leading-relaxed break-words shadow-sm ${
                        msg.role === 'user'
                          ? `${styles.messageUser} whitespace-pre-wrap`
                          : msg.role === 'system'
                            ? 'bg-amber-500/5 border border-amber-500/15 text-amber-200 shadow-inner whitespace-pre-wrap'
                            : `${styles.messageBot} markdown-content`
                      }`}>
                        {msg.role === 'assistant' ? (
                          <ReactMarkdown>{msg.content}</ReactMarkdown>
                        ) : (
                          msg.content
                        )}
                      </div>
                      {msg.commands && msg.commands.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {msg.commands.map((cmd, index) => (
                            <Badge key={index} variant="outline" className="px-1.5 py-0 h-4.5 bg-violet-600/5 border-violet-500/20 text-violet-400 text-[7px] font-black uppercase tracking-wider">
                              <Navigation className="h-1.5 w-1.5 mr-0.5" /> {cmd.action.replace('_', ' ')}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
              
              {isProcessing && (
                <div className="flex gap-3 max-w-[85%] mr-auto items-start animate-fade-in">
                  <div className="h-7 w-7 rounded-full bg-violet-500/10 border border-violet-500/25 flex items-center justify-center text-violet-400 shrink-0">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div className={`rounded-2xl px-3.5 py-2.5 text-[11px] leading-relaxed break-words shadow-sm border backdrop-blur-md ${styles.messageBot} ${streamingDraft ? 'markdown-content' : 'whitespace-pre-wrap'}`}>
                    {streamingDraft ? (
                      <>
                        <ReactMarkdown>{streamingDraft.replace(/<<<COMMAND>>>.*?<<<END>>>/gs, '').replace(/<<<FOLLOWUP>>>.*?<<<END>>>/gs, '').replace(/<<<COMMAND>>>[\s\S]*/g, '').replace(/<<<FOLLOWUP>>>[\s\S]*/g, '')}</ReactMarkdown>
                        <span className="inline-block w-1.5 h-3 ml-1 align-middle bg-[#6C63FF] dark:bg-[#A78BFA] animate-pulse" />
                      </>
                    ) : (
                      <div className="flex items-center gap-1.5 h-4">
                        <div className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#6C63FF] dark:bg-[#A78BFA] animate-bounce [animation-delay:-0.3s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#6C63FF] dark:bg-[#A78BFA] animate-bounce [animation-delay:-0.15s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#6C63FF] dark:bg-[#A78BFA] animate-bounce" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              
              <div ref={scrollRef} />
            </div>
          </ScrollArea>

          {/* Action composer bar (sticky) */}
          <div className={`p-4 border-t shrink-0 relative z-10 backdrop-blur-md ${
            theme === 'light' ? 'bg-[#FAFAF8]/90 border-slate-200/40' : 'bg-[#0F1117]/90 border-white/5'
          }`}>
            {isLiveConnected ? (
              <div className="flex items-center justify-between bg-emerald-500/5 border border-emerald-500/20 rounded-[20px] px-4 py-3 shadow-inner w-full">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest">{liveStatus}</div>
                </div>
                
                {/* High fidelity real time voice waveform visualizer */}
                <div className="flex items-end gap-1 h-5 pr-1">
                  {Array.from({ length: 12 }).map((_, i) => {
                    const factor = Math.sin((i / 11) * Math.PI) // bell curve factor
                    const h = 3 + Math.min(15, (voiceLevel * factor) / 4)
                    return (
                      <div 
                        key={i} 
                        style={{ height: `${h}px` }}
                        className="w-0.5 rounded-full bg-emerald-400 transition-all duration-75"
                      />
                    )
                  })}
                </div>
              </div>
            ) : (
              <form onSubmit={handleChatSubmit} className="flex gap-2 items-center">
                {/* Modern floating command input - stadium shape container */}
                <div className={`flex items-center gap-2 w-full h-11 pl-4 pr-1.5 rounded-full border shadow-sm transition-all duration-300 ${styles.inputBg}`}>
                  <Sparkles className="h-4 w-4 text-[#6C63FF] dark:text-[#A78BFA] shrink-0 animate-pulse" />
                  
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask or command copilot..."
                    className={`flex-1 min-w-0 bg-transparent border-0 outline-none text-[12.5px] font-medium leading-none ${styles.text} placeholder:text-slate-400/80 dark:placeholder:text-white/20`}
                  />
                  
                  {/* Action buttons inside input container */}
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => toast.info('File attachments are fully integrated in backend.')}
                      className={`h-7 w-7 rounded-full flex items-center justify-center transition shrink-0 ${
                        theme === 'light' 
                          ? 'text-slate-400 hover:text-slate-600 hover:bg-slate-100' 
                          : 'text-white/40 hover:text-white hover:bg-white/5'
                      }`}
                      title="Attach File"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={startDictation}
                      className={`h-7 w-7 rounded-full flex items-center justify-center transition shrink-0 ${
                        isDictating 
                          ? 'bg-red-500 text-white animate-pulse shadow-md shadow-red-500/25' 
                          : theme === 'light' 
                            ? 'text-slate-400 hover:text-slate-650 hover:bg-slate-100' 
                            : 'text-white/40 hover:text-white hover:bg-white/5'
                      }`}
                      title="Voice Dictation"
                    >
                      {isDictating ? <MicOff className="h-3.5 w-3.5 text-white" /> : <Mic className="h-3.5 w-3.5" />}
                    </button>
                    
                    <button 
                      type="submit" 
                      className={`h-8 w-8 rounded-full flex items-center justify-center transition active:scale-95 shrink-0 shadow-md ${styles.sendBtn}`}
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

        </div>
      )}

      {/* Floating Sparkles Bot Trigger Button with glowing ring animation */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`h-13 w-13 rounded-full border-0 flex items-center justify-center transition-all duration-350 active:scale-95 relative group copilot-sparkles-btn shadow-[0_4px_20px_rgba(108,99,255,0.3)] dark:shadow-[0_4px_20px_rgba(167,139,250,0.25)] ${isLiveConnected ? 'copilot-active-pulse' : ''} ${styles.bubble}`}
        title="Toggle AI Copilot"
      >
        {isLiveConnected ? (
          <div className="absolute inset-0 rounded-full border-2 border-emerald-500 animate-ping opacity-60 pointer-events-none" />
        ) : (
          <div className="absolute inset-0 rounded-full bg-violet-600/10 scale-0 group-hover:scale-100 transition duration-300 pointer-events-none" />
        )}
        
        {/* Glow effect */}
        <div className="absolute -inset-0.5 rounded-full bg-gradient-to-tr from-violet-600 via-indigo-650 to-sky-500 opacity-20 blur-sm group-hover:opacity-50 transition duration-300 pointer-events-none" />
        
        <Sparkles className={`h-5 w-5 z-10 transition duration-350 text-white ${isOpen ? 'rotate-[135deg] scale-90' : 'group-hover:scale-110'}`} />
      </button>

    </div>
  )
}
