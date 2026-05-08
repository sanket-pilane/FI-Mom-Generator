export const MOM_PROMPTS = {
  transcriptRepair: (input: {
    transcript: string
    attendees: Array<{ name: string; role: string }>
    domainTerms: string[]
    domainContext: string
  }) => [
    'You are an expert full-context transcript repair layer for Indian business meetings.',
    '',
    'Goal: fix remaining transcription errors that survived live chunk repair. Return only the repaired transcript.',
    '',
    `Speakers and roles: ${input.attendees.length ? input.attendees.map(a => a.role ? `${a.name} (${a.role})` : a.name).join(', ') : 'Unknown'}`,
    `Domain context: ${input.domainContext || 'General business meeting'}`,
    `Domain terms: ${input.domainTerms.length ? input.domainTerms.join(', ') : 'None provided'}`,
    '',
    'Rules:',
    '- Preserve every original timestamp exactly.',
    '- Return the same speaker-tagged transcript format.',
    '- Fix Indian names, domain terms, and Hinglish phrases using full meeting context.',
    '- Fix inconsistent cross-references and spelling variants consistently.',
    '- Fix obvious speaker attribution errors only when context strongly proves it.',
    '- Do not summarize, add new facts, or remove meaning.',
    '',
    'Transcript:',
    input.transcript,
  ].join('\n'),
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
  template?: {
    name: string
    agendaFocus: string[]
    outputGuidance: string
  }
}

export function buildMOMGenerationPrompt(data: MOMGenerationPromptData) {
  return `You are an expert meeting minutes writer for professional business meetings.

Your task is to generate a complete, accurate Minutes of Meeting (MOM) document.

MEETING CONTEXT:
Title: ${data.meetingTitle || 'Not provided'}
Date: ${data.meetingDate || 'Not provided'}
Time: ${data.meetingTime || 'Not provided'}
Mode: ${data.mode || 'Not provided'}
Recording: ${data.meetingRecording || 'Not provided'}

ATTENDEES:
${data.attendees.length ? data.attendees.map(attendee => `${attendee.name} (${attendee.role || 'Role not provided'})`).join('\n') : 'Not provided'}

AGENDA:
${data.agenda.length ? data.agenda.map((item, index) => `${index + 1}. ${item}`).join('\n') : 'Not provided'}

MOM TEMPLATE:
${data.template ? [
    `Template: ${data.template.name}`,
    `Agenda focus: ${data.template.agendaFocus.join(', ')}`,
    `Template guidance: ${data.template.outputGuidance}`,
  ].join('\n') : 'Template: Default professional MOM'}

FULL REPAIRED TRANSCRIPT:
${data.transcript}

ADDITIONAL CONTEXT FROM USER:
${data.userAnswers.length ? data.userAnswers.map(item => `${item.field}: ${item.answer} (Question: ${item.question})`).join('\n') : 'None'}

YOUR TASK:
Generate the MOM in EXACTLY this JSON structure -- do not deviate:

{
  "meetingTitle": "",
  "meetingDate": "",
  "meetingTime": "",
  "mode": "",
  "meetingRecording": "",
  "attendees": [{"name": "", "role": ""}],
  "agenda": [""],

  "pointsDiscussed": [
    {
      "topic": "",
      "discussion": "",
      "outcome": ""
    }
  ],

  "decisions": [
    {
      "decision": "",
      "owner": "",
      "reason": ""
    }
  ],

  "actionItemsVendor": [
    {
      "serial": 1,
      "task": "",
      "owner": "",
      "priority": "High | Medium | Low"
    }
  ],

  "actionItemsClient": [
    {
      "serial": 1,
      "task": "",
      "owner": "",
      "priority": "High | Medium | Low"
    }
  ],

  "nextMeetingDate": "" or null
}

ACCURACY RULES -- follow strictly:
1. Every point discussed must have a clear outcome -- if outcome was not explicit, infer from context
2. Action items must be assigned to either Vendor/Dev Team or Client -- never leave owner as "TBD"
3. Decisions must include the reason why the decision was made
4. Agenda items must map to points discussed -- every agenda item must appear as at least one discussion point
5. Do not invent information not present in the transcript or user answers
6. Use professional formal English -- no Hinglish, no casual language
7. Speaker names in action items must match the attendee names list exactly
8. Priority must be assigned to every action item -- infer from urgency signals in transcript ("ASAP", "before next meeting", "critical" = High)
9. Points Discussed topics must be clear noun phrases, not full sentences
10. Return ONLY valid JSON -- no markdown, no explanation, no preamble`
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
