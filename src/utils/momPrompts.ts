export const MOM_PROMPTS = {
  transcriptRepair: (input: {
    transcript: string
    attendees: Array<{ name: string; role: string }>
    domainTerms: string[]
    domainContext: string
    languageMode?: string
  }) => {
    const isHinglish = input.languageMode === 'multi'
    return [
      'You are an expert full-context transcript repair layer for Indian business meetings.',
      '',
      'Goal: fix remaining transcription errors that survived live chunk repair. Return only the repaired transcript.',
      '',
      `Speakers and roles: ${input.attendees.length ? input.attendees.map(a => a.role ? `${a.name} (${a.role})` : a.name).join(', ') : 'Unknown'}`,
      `Domain context: ${input.domainContext || 'General business meeting'}`,
      `Domain terms: ${input.domainTerms.length ? input.domainTerms.join(', ') : 'None provided'}`,
      `Language mode: ${isHinglish ? 'Hinglish (Hindi-English code-mixing) — speakers switch languages mid-sentence' : 'English (Indian)'}`,
      '',
      'Rules:',
      '- Preserve every original timestamp exactly.',
      '- Return the same speaker-tagged transcript format.',
      '- Fix Indian names and domain terms using full meeting context.',
      isHinglish
        ? '- Translate ALL Hindi text (Devanagari or Latin script) into professional English. Preserve Hindi proper nouns, person names, and untranslatable business terms exactly as spoken.'
        : '- Fix Hinglish phrases to clean professional English where meaning is clear.',
      '- Fix inconsistent cross-references and spelling variants consistently.',
      '- Fix obvious speaker attribution errors only when context strongly proves it.',
      '- Do not summarize, add new facts, or remove meaning.',
      '',
      'Transcript:',
      input.transcript,
    ].join('\n')
  },
  gapDetection: (transcript: string) => [
    'Analyze this repaired transcript for Minutes of Meeting readiness.',
    'Return strict JSON only. No markdown.',
    '',
    'Schema:',
    '{',
    '  "meetingTitle": "extracted or null",',
    '  "meetingDate": "extracted or null",',
    '  "meetingTime": "extracted or null",',
    '  "mode": "extracted or null",',
    '  "meetingRecording": "extracted or null",',
    '  "attendees": [{"name": "", "role": ""}],',
    '  "agenda": ["topic1", "topic2"],',
    '  "missingFields": ["meetingDate", "agenda"],',
    '  "confidence": {',
    '    "pointsDiscussed": 0.95,',
    '    "decisions": 0.88,',
    '    "actionItems": 0.91',
    '  },',
    '  "extractedPoints": [],',
    '  "extractedDecisions": [],',
    '  "extractedActionItems": []',
    '}',
    '',
    'Only include a field in missingFields when the transcript lacks enough information for a complete MOM.',
    '',
    'Repaired transcript:',
    transcript,
  ].join('\n'),
  fieldLookup: (transcript: string, field: string, question: string) => [
    'Re-read this meeting transcript for one missing MOM field.',
    'Return strict JSON only. No markdown.',
    '',
    'Schema:',
    '{ "found": true, "value": "extracted value" }',
    '',
    `Field: ${field}`,
    `Question that would be asked: ${question}`,
    '',
    'Rules:',
    '- Return found true only if the answer is clearly present in the transcript.',
    '- Consider equivalent mentions, including dates, days, times, names, roles, owners, priorities, and recording references.',
    '- If the answer is unclear or inferred weakly, return { "found": false, "value": "" }.',
    '',
    'Transcript:',
    transcript,
  ].join('\n'),
  gapQuestionSystem: [
    'Ask one concise clarifying question at a time.',
    'Only ask about missing decisions, owners, due dates, blockers, or unclear outcomes.',
    'Stop when enough information exists to draft a useful MOM.',
  ].join(' '),
  gapQuestionUser: (transcript: string, answeredGaps: string[]) => [
    'Transcript:',
    transcript,
    '',
    'Known clarifications:',
    answeredGaps.length ? answeredGaps.join('\n') : 'None',
    '',
    'Return the next single question only.',
  ].join('\n'),
  momGenerationSystem: [
    'Generate a concise Minutes of Meeting document.',
    'Use only the transcript and supplied clarifications.',
    'Prefer short bullets and avoid inventing owners or deadlines.',
  ].join(' '),
  momGenerationUser: (transcript: string, answeredGaps: string[]) => [
    'Transcript:',
    transcript,
    '',
    'Clarifications:',
    answeredGaps.length ? answeredGaps.join('\n') : 'None',
    '',
    'Return structured MOM content with summary, decisions, action items, blockers, and next steps.',
  ].join('\n'),
}

export interface MOMGenerationPromptData {
  meetingTitle: string
  meetingDate: string
  meetingTime: string
  mode: string
  meetingRecording: string
  attendees: Array<{ name: string; role: string }>
  agenda: string[]
  transcript: string
  userAnswers: Array<{ field: string; question: string; answer: string }>
  languageMode?: string
  meetingDurationMinutes?: number
  meetingType?: string
  template?: {
    name: string
    agendaFocus: string[]
    outputGuidance: string
  }
}

const MEETING_TYPE_LABELS: Record<string, string> = {
  general: 'General Meeting',
  requirement_gathering: 'Requirement Gathering',
  sprint_review: 'Sprint Review',
  client_review: 'Client Review',
  internal_standup: 'Internal Standup',
}

export function buildMOMGenerationSystemPrompt(data: MOMGenerationPromptData): string {
  const hinglishNote = data.languageMode === 'multi'
    ? 'LANGUAGE: Transcript contains Hinglish (Hindi-English). Generate MOM entirely in English. Translate Hindi speech to English meaning. Preserve Hindi proper nouns, names, and untranslatable business terms exactly as spoken.\n\n'
    : ''

  const templateNote = data.template
    ? `TEMPLATE: ${data.template.name}\nFocus areas: ${data.template.agendaFocus.join(', ')}\nGuidance: ${data.template.outputGuidance}\n\n`
    : ''

  const isStandup = data.meetingType === 'internal_standup'
  const standupNote = isStandup
    ? 'MEETING TYPE: Internal Standup — keep output BRIEF. Focus only on decisions made and action items assigned. The key_discussions array should contain at most 3 items. Skip lengthy points_discussed. executive_summary should be 1-2 sentences maximum. Omit risks_and_concerns unless explicitly raised.\n\n'
    : ''

  const isSprintReview = data.meetingType === 'sprint_review'
  const sprintReviewNote = isSprintReview
    ? 'MEETING TYPE: Sprint Review — Structure output to highlight: (1) completed user stories with acceptance status in key_discussions, (2) demo items or features showcased, (3) sprint velocity or capacity metrics if mentioned, (4) retrospective items (went well / to improve) as a dedicated key_discussion topic. action_items should capture follow-ups from blockers and retro improvement points. Set metadata.meeting_type to "Sprint Review".\n\n'
    : ''

  const isClientReview = data.meetingType === 'client_review'
  const clientReviewNote = isClientReview
    ? 'MEETING TYPE: Client Review — Structure output to highlight: (1) items explicitly approved by the client, (2) change requests raised by the client, (3) items pending client decision or sign-off, (4) commercial or timeline concerns raised. In the decisions array, note whether vendor or client made each decision. executive_summary should use client-facing language — avoid internal jargon. Set metadata.meeting_type to "Client Review".\n\n'
    : ''

  const hasSpecificTypeNote = isStandup || isSprintReview || isClientReview
  const meetingTypeNote = !hasSpecificTypeNote && data.meetingType && data.meetingType !== 'general'
    ? `MEETING TYPE: ${MEETING_TYPE_LABELS[data.meetingType] ?? data.meetingType}. Use this to set metadata.meeting_type appropriately.\n\n`
    : ''

  return `You are an expert meeting minutes writer for Indian B2B project meetings. Your output is the official legal record of this meeting.

${hinglishNote}${standupNote}${sprintReviewNote}${clientReviewNote}${meetingTypeNote}${templateNote}ACCURACY RULES — follow these exactly:
- Extract title, date, time, mode, attendees, and agenda FROM the transcript if not provided in context
- Only mark as a decision if transcript clearly contains: "agreed", "confirmed", "we will", "decided", "approved", "yes let's do", "it's finalised"
- Never invent owners, due dates, names, budgets, or figures not present in the transcript
- agenda_items: if explicit agenda items were stated at the meeting start, list them verbatim; otherwise derive 3-5 concise topic labels (3-6 words each) from the main discussion topics covered — never return an empty array
- action_items.group: use "Vendor/Dev Team" for vendor/developer tasks, "Client" for client tasks, exact team name if mentioned
- For joint ownership write: "Name1/Name2"
- key_discussions: cover every significant topic — do not skip anything
- executive_summary: 2–4 sentences, specific, covers main outcome
- Return ONLY a valid JSON object. No markdown fences, no explanation text.`
}

export function buildMOMGenerationUserPrompt(data: MOMGenerationPromptData): string {
  const ctx: string[] = [
    `Meeting Title: ${data.meetingTitle || '(extract from transcript)'}`,
    `Date: ${data.meetingDate || '(extract from transcript)'}`,
    `Time: ${data.meetingTime || '(extract from transcript)'}`,
    `Mode: ${data.mode || '(extract from transcript)'}`,
    `Recording: ${data.meetingRecording || 'Not provided'}`,
  ]

  if (data.attendees.length) {
    ctx.push(`Attendees:\n${data.attendees.map(a => `  - ${a.name} (${a.role || 'Unknown'})`).join('\n')}`)
  } else {
    ctx.push('Attendees: (extract from transcript)')
  }

  if (data.agenda.length) {
    ctx.push(`Agenda:\n${data.agenda.map((item, i) => `  ${i + 1}. ${item}`).join('\n')}`)
  }

  if (data.meetingDurationMinutes != null) {
    ctx.push(`Duration: ${data.meetingDurationMinutes} minutes`)
  }

  if (data.userAnswers.length) {
    ctx.push(`Additional context from user:\n${data.userAnswers.map(item => `  ${item.field}: ${item.answer}`).join('\n')}`)
  }

  return `MEETING CONTEXT:
${ctx.join('\n')}

FULL REPAIRED TRANSCRIPT:
---
${data.transcript}
---

Generate the MOM JSON now. Use this exact structure:

{
  "metadata": {
    "title": "string — extract from transcript if not in context",
    "meeting_type": "e.g. Weekly Sync / Client Review / Sprint Planning",
    "date": "string or null",
    "date_time": "string or null",
    "mode": "Online / Offline / Hybrid or null",
    "meeting_recording": "URL or null",
    "duration": "${data.meetingDurationMinutes != null ? `${data.meetingDurationMinutes} minutes` : 'estimated e.g. 45 minutes'}",
    "facilitator": "name or empty string",
    "attendees": [{ "name": "string", "role": "string" }]
  },
  "executive_summary": "2-4 sentence paragraph — meeting purpose and key outcome",
  "agenda_items": ["string"],
  "key_discussions": [{ "topic": "3-6 word noun phrase", "summary": "1-3 factual sentences", "outcome": "concrete result or Pending further discussion" }],
  "decisions": [{ "decision": "string", "decided_by": "string", "rationale": "string" }],
  "action_items": [{ "serial": 1, "task": "string", "owner": "exact name from attendees", "group": "Vendor/Dev Team or Client", "priority": "High or Medium or Low", "due_date": "string or empty string" }],
  "risks_and_concerns": [{ "risk": "string", "raised_by": "string", "impact": "string" }],
  "next_steps": "brief paragraph",
  "next_meeting": "date/time string or null",
  "low_confidence_items": [{ "topic": "string", "note": "string" }],
  "clarification_questions": [{ "question": "string", "context": "string" }]
}`
}

export function buildMOMGenerationPrompt(data: MOMGenerationPromptData): string {
  return `${buildMOMGenerationSystemPrompt(data)}\n\n${buildMOMGenerationUserPrompt(data)}`
}

export function buildPreMeetingBriefPrompt(input: string) {
  return `You are Meeting 360's pre-meeting preparation assistant.

The user pasted a previous MOM, previous meeting notes, or upcoming agenda.

Generate a concise 1-page pre-meeting brief in professional English with these sections:
1. Context From Last Meeting
2. Pending Follow-ups
3. Decisions / Risks To Revisit
4. Suggested Agenda For This Meeting
5. Questions To Ask

Rules:
- Use only the pasted content.
- If something is not present, say "Not mentioned".
- Keep bullets short and actionable.
- Preserve names, owners, and dates exactly when present.

Pasted content:
${input}`
}
