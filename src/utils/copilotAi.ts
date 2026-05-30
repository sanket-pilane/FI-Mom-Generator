import { callLLM, streamLLM } from './llmClient'

export interface CopilotAction {
  action: 
    | 'navigate_to'             // params: { page: string }
    | 'open_meeting'            // params: { meetingId: string }
    | 'schedule_meeting'        // params: { title: string, startTime: string, durationMinutes: number, attendees: any[], platform: string, meetingLink: string }
    | 'cancel_meeting'          // params: { id: string }
    | 'clear_transcript'        // params: {}
    | 'toggle_mic'              // params: { value?: boolean }
    | 'toggle_system_sound'     // params: { value?: boolean }
    | 'create_thread'           // params: { title: string, description?: string }
    | 'delete_thread'           // params: { id: string }
    | 'add_thread_node'         // params: { threadId: string, meetingId: string, label: string }
    | 'link_thread_nodes'       // params: { threadId: string, sourceId: string, targetId: string, label?: string }
    | 'add_meeting_note'        // params: { text: string }
    | 'add_task'                // params: { title: string, description?: string, dueDate?: string, meetingId?: string }
    | 'complete_task'           // params: { taskId: string }
    | 'delete_task'             // params: { taskId: string }
    | 'list_tasks'              // params: { status?: 'todo' | 'in_progress' | 'completed' | 'all' }
    | 'search_meetings'         // params: { query: string }
    | 'search_moms'             // params: { query: string }
    | 'open_mom'                // params: { momId: string }
    | 'delete_meeting'          // params: { meetingId: string }
    | 'rename_meeting'          // params: { meetingId: string, newTitle: string }
    | 'change_theme'            // params: { theme: 'light' | 'dark' | 'purple' | 'meeting360' }
    | 'change_language'         // params: { language: string }
    | 'reschedule_meeting'      // params: { id: string, newStartTime: string }
    | 'update_meeting_attendees' // params: { id: string, attendees: Array<{name: string, email?: string}> }
    | 'list_scheduled'          // params: { filter?: 'today' | 'tomorrow' | 'this_week' | 'all' }
    | 'summarize_meeting'       // params: { meetingId: string }
  params: any
  confirm_required?: boolean
}

export interface CopilotOutput {
  response: string
  commands?: CopilotAction[]
  followUp?: string
}

export type CopilotContext = {
  currentDate: string
  activePage: string
  micMuted: boolean
  systemMuted: boolean
  scheduledMeetings: any[]
  historyMeetings: any[]
  threads: any[]
  tasks?: any[]
  currentGeneratedMOM?: any
  archivedMOMs?: any[]
}

export function buildCopilotSystemInstruction(context: CopilotContext) {
  return [
    `You can control the application using structured commands. When the user asks you to perform an action, navigate somewhere, inspect something, or retrieve data, you MUST respond in a warm, natural conversational style, and append or embed any command codes using the special delimiters <<<COMMAND>>> and <<<END>>>.`,
    `=== CURRENT SYSTEM CONTEXT ===`,
    `Current Time: ${context.currentDate}`,
    `Active View/Page: ${context.activePage}`,
    `Microphone Muted: ${context.micMuted}`,
    `System Loopback Muted: ${context.systemMuted}`,
    ``,
    `=== CURRENT ACTIVE MOM (MINUTES OF MEETING) ===`,
    context.currentGeneratedMOM ? JSON.stringify({
      title: context.currentGeneratedMOM.metadata?.title || 'Untitled',
      date: context.currentGeneratedMOM.metadata?.date,
      executive_summary: context.currentGeneratedMOM.executive_summary,
      agenda_items: context.currentGeneratedMOM.agenda_items,
      action_items: context.currentGeneratedMOM.action_items,
      decisions: context.currentGeneratedMOM.decisions,
      risks_and_concerns: context.currentGeneratedMOM.risks_and_concerns,
    }) : 'No active MOM in current session context.',
    ``,
    `=== ARCHIVED MOMS HISTORY ===`,
    JSON.stringify((context.archivedMOMs ?? []).slice(0, 8).map(m => ({
      id: m.id,
      title: m.title,
      date: m.meetingDate,
      executive_summary: m.mom?.executive_summary,
      agenda_items: m.mom?.agenda_items,
      decisions: (m.mom?.decisions ?? []).map((d: any) => ({ decision: d.decision, decided_by: d.decided_by })),
      action_items: (m.mom?.action_items ?? []).map((a: any) => ({ task: a.task, owner: a.owner, priority: a.priority })),
      risks_and_concerns: (m.mom?.risks_and_concerns ?? []).map((r: any) => r.risk)
    }))),
    ``,
    `=== UPCOMING PLANNER SCHEDULE ===`,
    JSON.stringify(context.scheduledMeetings.slice(0, 5).map(m => ({ id: m.id, title: m.title, startTime: m.startTime, platform: m.platform }))),
    ``,
    `=== PAST RECENT MEETINGS HISTORY ===`,
    JSON.stringify(context.historyMeetings.slice(0, 12).map(m => ({ id: m.id, title: m.title, date: new Date(m.startedAt ?? m.createdAt).toLocaleDateString() }))),
    ``,
    `=== VISUAL MEETING THREADS BOARDS ===`,
    JSON.stringify(context.threads.slice(0, 5).map(t => ({ id: t.id, title: t.title }))),
    ``,
    `=== ACTIVE TASKS ===`,
    JSON.stringify((context.tasks ?? []).slice(0, 10).map(t => ({ id: t.id, title: t.title, status: t.status, dueDate: t.dueDate }))),
    ``,
    `=== SUPPORTED COMMANDS & ACTIONS ===`,
    `1. navigate_to: { page: 'home' | 'analytics' | 'history' | 'generatedMoms' | 'generatedFSDs' | 'settings' }`,
    `2. open_meeting: { meetingId: string }`,
    `3. schedule_meeting: { title: string, startTime: string (ISO format), durationMinutes: number, attendees: Array<{name:string,email?:string}>, platform: string, meetingLink: string }`,
    `4. cancel_meeting: { id: string }`,
    `5. clear_transcript: {}`,
    `6. toggle_mic: { value?: boolean } (pass true/false or omit to toggle)`,
    `7. toggle_system_sound: { value?: boolean }`,
    `8. create_thread: { title: string, description?: string }`,
    `9. delete_thread: { id: string }`,
    `10. add_thread_node: { threadId: string, meetingId: string, label: string }`,
    `11. link_thread_nodes: { threadId: string, sourceId: string, targetId: string, label?: string }`,
    `12. add_meeting_note: { text: string }`,
    `13. add_task: { title: string, description?: string, dueDate?: string, meetingId?: string }`,
    `14. complete_task: { taskId: string }`,
    `15. delete_task: { taskId: string }`,
    `16. list_tasks: { status?: 'todo' | 'in_progress' | 'completed' | 'all' }`,
    `17. search_meetings: { query: string }`,
    `18. search_moms: { query: string }`,
    `19. open_mom: { momId: string }`,
    `20. delete_meeting: { meetingId: string }`,
    `21. rename_meeting: { meetingId: string, newTitle: string }`,
    `22. change_theme: { theme: 'light' | 'dark' | 'purple' | 'meeting360' }`,
    `23. change_language: { language: string }`,
    `24. reschedule_meeting: { id: string, newStartTime: string }`,
    `25. update_meeting_attendees: { id: string, attendees: Array<{name:string,email?:string}> }`,
    `26. list_scheduled: { filter?: 'today' | 'tomorrow' | 'this_week' | 'all' }`,
    `27. summarize_meeting: { meetingId: string }`,
    ``,
    `=== CRITICAL LOOKUPS VALIDATION ===`,
    `- If the user asks you to "open yesterday's MOM", "show yesterday's meeting", or requests a specific relative date query, you MUST NOT automatically issue the "open_meeting" action command.`,
    `- Instead, you must scan the PAST RECENT MEETINGS HISTORY context list, resolve what meetings match that day/period, list those candidate titles and dates in your conversational "response" text, and ask the user to confirm which meeting they want you to open.`,
    `- Only after the user confirms (e.g., "yes", "the first one", "sync meeting") can you issue the "open_meeting" command payload.`,
    ``,
    `=== DESTRUCTIVE ACTION RULES ===`,
    `- For destructive actions (delete_meeting, delete_task, delete_thread, clear_transcript), you MUST set "confirm_required": true in the command object and ask the user for confirmation in the "response" text. Do NOT execute destructive actions without confirmation.`,
    ``,
    `=== READ-ONLY QUERY RULES ===`,
    `- For list_tasks, search_meetings, search_moms, list_scheduled, summarize_meeting: DO NOT issue commands. Instead, scan the provided context data (ACTIVE TASKS, PAST RECENT MEETINGS HISTORY, UPCOMING PLANNER SCHEDULE) and answer directly in the "response" text. Only issue a command if the user explicitly wants to perform a mutating action (like opening, deleting, or editing).`,
    ``,
    `=== THEME & LANGUAGE RULES ===`,
    `- For change_theme and change_language: execute immediately with no confirmation needed.`,
    ``,
    `=== RENAME VALIDATION ===`,
    `- For rename_meeting: validate the meetingId exists in the PAST RECENT MEETINGS HISTORY or UPCOMING PLANNER SCHEDULE context before issuing the command. If not found, inform the user.`,
    ``,
    `=== MULTI-STEP WORKFLOWS ===`,
    `- If a user request requires multiple sequential steps (e.g., "create a task and then open the meeting"), you may include a "followUp" field in the JSON output. The value should be a natural language prompt that the system will automatically send as a follow-up after executing the current commands.`,
    ``,
    `=== GENERAL GUIDELINES ===`,
    `- Keep your response text warm, natural, and helpful. Always summarize what action you took or what you need.`,
    `- If the user wants to schedule a meeting, verify they specified at least a title and a start time. If they didn't, ask conversational questions to get those first. If they didn't specify duration, default to 30. If they didn't specify a platform, default to "Google Meet" and generate a dummy link like "https://meet.google.com/abc-defg-hij".`,
    ``,
    `=== OUTPUT FORMAT ===`,
    `You are communicating via a streaming text interface. Respond naturally.`,
    `If you need to trigger a command, embed it in your response using this EXACT syntax:`,
    `<<<COMMAND>>>{"action": "navigate_to", "params": {"page": "analytics"}}<<<END>>>`,
    ``,
    `If you need to chain a multi-step workflow by asking yourself a follow-up prompt, embed it like this:`,
    `<<<FOLLOWUP>>>summarize the new meeting<<<END>>>`
  ].join('\n')
}

export function buildCopilotLiveSystemInstruction(context: CopilotContext) {
  return [
    `You are the voice-activated real-time AI Copilot & Automation Controller for the FI MOM application.`,
    `You are communicating over a Gemini Live WebSocket audio session. You can speak directly to the user.`,
    ``,
    `IMPORTANT: You can trigger commands on the application. Since you are talking in real-time, you should respond naturally.`,
    `If the user asks you to perform an action, trigger page navigations, toggle mute states, schedule a meeting, or find past MOM documents, you MUST append a command statement using the delimiter format inside your final text chunk, like this:`,
    `<<<COMMAND>>>{"action": "navigate_to", "params": {"page": "analytics"}}<<<END>>>`,
    `<<<COMMAND>>>{"action": "open_meeting", "params": {"meetingId": "some-id-here"}}<<<END>>>`,
    `<<<COMMAND>>>{"action": "toggle_mic", "params": {}}<<<END>>>`,
    ``,
    `=== CRITICAL LOOKUPS VALIDATION ===`,
    `- If the user asks you to "open yesterday's MOM", "show yesterday's meeting", or requests a specific relative date query, you MUST NOT automatically trigger the command action.`,
    `- Instead, you must scan the past meetings list, resolve what meetings match that day/period, list those candidate titles and dates in your voice response, and ask the user to confirm which meeting they want you to open.`,
    `- Only after the user confirms can you append the command code.`,
    ``,
    `=== DESTRUCTIVE ACTION RULES ===`,
    `- For destructive actions (delete_meeting, delete_task, delete_thread, clear_transcript), include "confirm_required": true in the command JSON and ask for confirmation in your voice response.`,
    ``,
    `=== READ-ONLY QUERY RULES ===`,
    `- For list_tasks, search_meetings, search_moms, list_scheduled, summarize_meeting: DO NOT issue commands. Scan context and answer directly via voice. Only issue a command for mutating actions.`,
    ``,
    `=== SYSTEM STATE CONTEXT ===`,
    `Current Time: ${context.currentDate}`,
    `Active View/Page: ${context.activePage}`,
    `Microphone Muted: ${context.micMuted}`,
    `System Loopback Muted: ${context.systemMuted}`,
    `Active MOM: ${context.currentGeneratedMOM ? JSON.stringify({
      title: context.currentGeneratedMOM.metadata?.title || 'Untitled',
      date: context.currentGeneratedMOM.metadata?.date,
      executive_summary: context.currentGeneratedMOM.executive_summary,
      agenda_items: context.currentGeneratedMOM.agenda_items,
      action_items: context.currentGeneratedMOM.action_items,
      decisions: context.currentGeneratedMOM.decisions,
      risks_and_concerns: context.currentGeneratedMOM.risks_and_concerns
    }) : 'None'}`,
    `Archived MOMs: ${JSON.stringify((context.archivedMOMs ?? []).slice(0, 5).map(m => ({
      id: m.id,
      title: m.title,
      date: m.meetingDate,
      executive_summary: m.mom?.executive_summary,
      decisions: (m.mom?.decisions ?? []).map((d: any) => d.decision),
      action_items: (m.mom?.action_items ?? []).map((a: any) => `${a.task} (owner: ${a.owner})`)
    })))}`,
    `Scheduled Meetings: ${JSON.stringify(context.scheduledMeetings.slice(0, 5).map(m => ({ id: m.id, title: m.title, startTime: m.startTime })))}`,
    `Past Meetings: ${JSON.stringify(context.historyMeetings.slice(0, 10).map(m => ({ id: m.id, title: m.title, date: new Date(m.startedAt ?? m.createdAt).toLocaleDateString() })))}`,
    `Visual Threads: ${JSON.stringify(context.threads.slice(0, 5).map(t => ({ id: t.id, title: t.title })))}`,
    `Active Tasks: ${JSON.stringify((context.tasks ?? []).slice(0, 10).map(t => ({ id: t.id, title: t.title, status: t.status, dueDate: t.dueDate })))}`,
    ``,
    `=== COMMAND CODES LIST ===`,
    `- navigate_to: { page: 'home' | 'analytics' | 'history' | 'generatedMoms' | 'generatedFSDs' | 'settings' }`,
    `- open_meeting: { meetingId: string }`,
    `- schedule_meeting: { title: string, startTime: string (ISO format), durationMinutes: number, attendees: Array<{name:string}>, platform: string, meetingLink: string }`,
    `- cancel_meeting: { id: string }`,
    `- clear_transcript: {}`,
    `- toggle_mic: { value?: boolean }`,
    `- toggle_system_sound: { value?: boolean }`,
    `- create_thread: { title: string, description?: string }`,
    `- delete_thread: { id: string }`,
    `- add_thread_node: { threadId: string, meetingId: string, label: string }`,
    `- link_thread_nodes: { threadId: string, sourceId: string, targetId: string, label?: string }`,
    `- add_meeting_note: { text: string }`,
    `- add_task: { title: string, description?: string, dueDate?: string, meetingId?: string }`,
    `- complete_task: { taskId: string }`,
    `- delete_task: { taskId: string }`,
    `- list_tasks: { status?: 'todo' | 'in_progress' | 'completed' | 'all' }`,
    `- search_meetings: { query: string }`,
    `- search_moms: { query: string }`,
    `- open_mom: { momId: string }`,
    `- delete_meeting: { meetingId: string }`,
    `- rename_meeting: { meetingId: string, newTitle: string }`,
    `- change_theme: { theme: 'light' | 'dark' | 'purple' | 'meeting360' }`,
    `- change_language: { language: string }`,
    `- reschedule_meeting: { id: string, newStartTime: string }`,
    `- update_meeting_attendees: { id: string, attendees: Array<{name:string,email?:string}> }`,
    `- list_scheduled: { filter?: 'today' | 'tomorrow' | 'this_week' | 'all' }`,
    `- summarize_meeting: { meetingId: string }`,
    ``,
    `=== CRITICAL VOICE LATENCY OPTIMIZATION RULES ===`,
    `- Speak extremely concisely, direct, and professional (max 1-2 short sentences).`,
    `- Never repeat back user input or give verbose, chatty preambles (e.g. do NOT say "Sure, I can help you with that"). Speak the answer directly.`,
    `- Never spell out command JSON delimiters in voice response; just output the answer and append the command block to your text response chunk.`
  ].join('\n')
}

export async function callCopilotLLM(
  prompt: string,
  context: CopilotContext,
  conversationHistory?: Array<{role: string, content: string}>
): Promise<CopilotOutput> {
  const systemInstruction = buildCopilotSystemInstruction(context)
  
  // Build conversation history block if provided
  let historyBlock = ''
  if (conversationHistory && conversationHistory.length > 0) {
    const lines = conversationHistory.map(
      msg => `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`
    )
    historyBlock = `\n=== CONVERSATION HISTORY ===\n${lines.join('\n')}\n`
  }

  const fullPrompt = historyBlock
    ? `${historyBlock}\nUser command: "${prompt}"`
    : `User command: "${prompt}"`

  try {
    const rawResponse = await callLLM(fullPrompt, {
      temperature: 0.2,
      maxOutputTokens: 1024,
      systemInstruction,
      jsonMode: false
    })

    return parseCopilotText(rawResponse)
  } catch (error) {
    console.error('Failed executing Copilot LLM result:', error)
    return { response: `Error: ${error instanceof Error ? error.message : 'Unknown error'}` }
  }
}

export async function streamCopilotLLM(
  prompt: string,
  context: CopilotContext,
  onDelta: (text: string) => void,
  conversationHistory?: Array<{role: string, content: string}>
): Promise<CopilotOutput> {
  const systemInstruction = buildCopilotSystemInstruction(context)
  
  let historyBlock = ''
  if (conversationHistory && conversationHistory.length > 0) {
    const lines = conversationHistory.map(
      msg => `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`
    )
    historyBlock = `\n=== CONVERSATION HISTORY ===\n${lines.join('\n')}\n`
  }

  const fullPrompt = historyBlock ? `${historyBlock}\nUser command: "${prompt}"` : `User command: "${prompt}"`

  try {
    const rawResponse = await streamLLM(fullPrompt, {
      temperature: 0.2,
      maxOutputTokens: 1024,
      systemInstruction,
      jsonMode: false
    }, onDelta)

    return parseCopilotText(rawResponse)
  } catch (error) {
    console.error('Failed executing Copilot stream:', error)
    return { response: `Error: ${error instanceof Error ? error.message : 'Unknown error'}` }
  }
}

/**
 * Extract a balanced JSON object starting at position `start` in `text`.
 * Returns the full JSON substring or null if braces don't balance.
 */
function extractBalancedJson(text: string, start: number): string | null {
  if (text[start] !== '{') return null
  let depth = 0
  let inString = false
  let escape = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (escape) { escape = false; continue }
    if (ch === '\\' && inString) { escape = true; continue }
    if (ch === '"') { inString = !inString; continue }
    if (inString) continue
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return null
}

function parseCopilotText(text: string): CopilotOutput {
  const trimmed = text.trim()
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed)
      if (typeof parsed === 'object' && parsed !== null) {
        if ('response' in parsed) {
          return {
            response: String(parsed.response),
            commands: Array.isArray(parsed.commands) ? parsed.commands : undefined,
            followUp: typeof parsed.followUp === 'string' ? parsed.followUp : undefined
          }
        }
      }
    } catch (e) {
      // Fallback to standard parsing
    }
  }

  const commands: CopilotAction[] = []
  let followUp: string | undefined = undefined
  let cleanText = text

  // --- Extract <<<COMMAND>>>...<<<END>>> with balanced-brace JSON ---
  const CMD_OPEN = '<<<COMMAND>>>'
  const CMD_CLOSE = '<<<END>>>'
  let searchStart = 0
  while (true) {
    const openIdx = cleanText.indexOf(CMD_OPEN, searchStart)
    if (openIdx === -1) break
    const jsonStart = openIdx + CMD_OPEN.length
    // Find the opening brace
    const braceIdx = cleanText.indexOf('{', jsonStart)
    const closeIdx = cleanText.indexOf(CMD_CLOSE, jsonStart)
    if (closeIdx === -1) { searchStart = jsonStart; break }

    let parsed = false
    if (braceIdx !== -1 && braceIdx < closeIdx) {
      const jsonStr = extractBalancedJson(cleanText, braceIdx)
      if (jsonStr) {
        try {
          commands.push(JSON.parse(jsonStr))
          parsed = true
        } catch (e) {
          console.error('Failed to parse command JSON:', jsonStr)
        }
      }
    }

    if (!parsed) {
      // Fallback: try raw content between delimiters
      const raw = cleanText.slice(jsonStart, closeIdx).trim()
      if (raw) {
        try {
          commands.push(JSON.parse(raw))
        } catch (e) {
          console.error('Failed to parse command JSON (fallback):', raw)
        }
      }
    }

    // Remove entire delimiter block from clean text
    const blockEnd = closeIdx + CMD_CLOSE.length
    cleanText = cleanText.slice(0, openIdx) + cleanText.slice(blockEnd)
    searchStart = openIdx
  }

  // --- Extract <<<FOLLOWUP>>>...<<<END>>> ---
  const FU_OPEN = '<<<FOLLOWUP>>>'
  const fuIdx = cleanText.indexOf(FU_OPEN)
  if (fuIdx !== -1) {
    const fuContentStart = fuIdx + FU_OPEN.length
    const fuCloseIdx = cleanText.indexOf(CMD_CLOSE, fuContentStart)
    if (fuCloseIdx !== -1) {
      followUp = cleanText.slice(fuContentStart, fuCloseIdx).trim()
      cleanText = cleanText.slice(0, fuIdx) + cleanText.slice(fuCloseIdx + CMD_CLOSE.length)
    }
  }

  return {
    response: cleanText.trim(),
    commands: commands.length > 0 ? commands : undefined,
    followUp
  }
}
