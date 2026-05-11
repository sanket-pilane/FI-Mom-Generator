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
  template?: {
    name: string
    agendaFocus: string[]
    outputGuidance: string
  }
}

export function buildMOMGenerationPrompt(data: MOMGenerationPromptData) {
  const hinglishNote = data.languageMode === 'multi'
    ? `LANGUAGE NOTE: The transcript contains Hinglish (Hindi-English code-switching). Generate the MOM entirely in English. Translate Hindi speech to its English meaning. Preserve Hindi proper nouns, names, and untranslatable business terms as-is.\n\n`
    : ''

  return `You are an expert meeting minutes writer for Indian B2B project meetings. Your output will be used as the official record of this meeting.

${hinglishNote}MEETING CONTEXT:
Title: ${data.meetingTitle || 'Not provided'}
Date: ${data.meetingDate || 'Not provided'}
Time: ${data.meetingTime || 'Not provided'}
Mode: ${data.mode || 'Not provided'}
Recording: ${data.meetingRecording || 'Not provided'}

ATTENDEES (preserve roles exactly — Client / Vendor / Dev Team):
${data.attendees.length ? data.attendees.map(a => `${a.name} (${a.role || 'Unknown'})`).join('\n') : 'Not provided'}

AGENDA:
${data.agenda.length ? data.agenda.map((item, i) => `${i + 1}. ${item}`).join('\n') : 'Not provided'}

MOM TEMPLATE:
${data.template ? [`Template: ${data.template.name}`, `Agenda focus: ${data.template.agendaFocus.join(', ')}`, `Template guidance: ${data.template.outputGuidance}`].join('\n') : 'Default professional MOM'}

FULL REPAIRED TRANSCRIPT:
${data.transcript}

ADDITIONAL CONTEXT FROM USER:
${data.userAnswers.length ? data.userAnswers.map(item => `${item.field}: ${item.answer}`).join('\n') : 'None'}

OUTPUT RULES — follow every rule strictly:

ATTENDEES:
- Preserve attendee names and roles exactly from the attendee list above
- Role format: "Client/Project Lead", "Vendor/Dev Team", "Client (Business Analyst/SME)" etc.
- If a speaker in the transcript is not in the attendee list, infer role from context

POINTS DISCUSSED:
- topic: Short noun phrase (3–6 words), e.g. "Payment Failure Workflow", "Lead Scoring Logic"
- discussion: 1–3 sentences describing what was discussed — specific, technical, factual
- outcome: The concrete result or agreed next step from the discussion. Must be a definite statement, not vague. If no outcome was reached, write "Pending further discussion"
- CRITICAL: Do NOT include "Outcome:" text inside the discussion field — outcome goes in the separate outcome field ONLY
- Every agenda item must appear as at least one discussion point

DECISIONS:
- Capture only explicit decisions made — do NOT include pending items or open questions
- decision: Clear statement of what was decided
- owner: The party responsible (use "Vendor Team", "Client", or a specific name)
- reason: One sentence explaining why this decision was made
- Joint decisions: list both parties as owner, e.g. "Vendor Team / Client"

ACTION ITEMS:
- Assign each item to either actionItemsVendor (Vendor/Dev team tasks) or actionItemsClient (Client tasks)
- task: Specific, actionable task description
- owner: Exact name(s) from attendee list. For joint ownership use slash: "David/Prakesh"
- priority: High if flagged as urgent/ASAP/critical; Low if informational/optional; Medium otherwise
- Every action item must have an owner — never leave blank or "TBD"

GENERAL:
- Do NOT invent facts not present in the transcript or user answers
- Use professional formal English throughout
- nextMeetingDate: extract if mentioned, otherwise null`
}

export function buildPreMeetingBriefPrompt(input: string) {
  return `You are FI MOM's pre-meeting preparation assistant.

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
