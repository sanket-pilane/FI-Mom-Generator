import { callLLM, streamLLM, isLLMConfigured } from './llmClient'
import type { BAContext, CapturedRequirement, RequirementType } from '../store/baStore'

// ── Types ────────────────────────────────────────────────────────────────────

export interface AgendaItem {
  item: string
  covered: boolean
  summary?: string
}

export interface BALiveAnalysis {
  suggestedQuestions: string[]
  requirementGaps: string[]
  capturedRequirements: CapturedRequirement[]
  agendaCoverage: AgendaItem[]
}

export interface FSDRequirement {
  id: string
  description: string
  acceptanceCriteria: string[]
  priority: 'High' | 'Medium' | 'Low'
}

export interface FSDDocument {
  docInfo: {
    title: string
    client: string
    preparedFor: string
    version: string
    date: string
    preparedBy: string
    status: string
  }
  documentHistory: Array<{ date: string; version: string; description: string; preparedBy: string }>
  reviewApprovals: Array<{ name: string; role: string; reviewFocus: string; statusDate: string }>
  background: string
  objectives: string[]
  definitionOfDone: string[]
  scope: {
    inScope: string[]
    outOfScope: string[]
  }
  assumptions: string[]
  designPrinciples: string[]
  stakeholders: Array<{ name: string; role: string; primaryGoals: string; keyPermissions: string; notes: string }>
  solutionArchitecture: Array<{ capability: string; description: string; demoNotes: string }>
  functionalRequirements: FSDRequirement[]
  businessRules: FSDRequirement[]
  nonFunctionalRequirements: FSDRequirement[]
  integrationRequirements: FSDRequirement[]
  openItems: Array<{ id: string; item: string; raisedBy: string; priority: 'High' | 'Medium' | 'Low' }>
  signOff: Array<{ name: string; role: string; date: string; signature: string }>
}

// ── Live BA analysis ──────────────────────────────────────────────────────────

export async function analyzeLiveTranscriptForBA(
  transcriptChunk: string,
  baContext: BAContext,
  agendaItems: string[],
  alreadyAcceptedCount: number,
): Promise<BALiveAnalysis> {
  const prompt = buildBALivePrompt(transcriptChunk, baContext, agendaItems, alreadyAcceptedCount)
  const raw = await callLLM(prompt, { temperature: 0.2, maxOutputTokens: 4096 })
  try {
    return normalizeBAAnalysis(tryParseJson(raw))
  } catch {
    return emptyBAAnalysis(agendaItems)
  }
}

function buildBALivePrompt(
  chunk: string,
  ctx: BAContext,
  agendaItems: string[],
  acceptedCount: number,
): string {
  return `You are a live BA (Business Analyst) assistant helping capture requirements from a real-time meeting transcript.

PROJECT CONTEXT:
- Project: ${ctx.projectName || 'Unknown'}
- Client: ${ctx.clientName || 'Unknown'}
- Module: ${ctx.moduleDiscussed || 'Unknown'}
- Known requirements already documented: ${ctx.knownRequirements || 'None'}
- Already captured ${acceptedCount} accepted requirements in this session.

AGENDA ITEMS TO TRACK: ${agendaItems.length ? agendaItems.join(', ') : 'None specified'}

LATEST TRANSCRIPT CHUNK (last ~30 speaker segments):
---
${chunk.slice(0, 8000)}
---

Return ONLY valid JSON (no markdown, no explanation):
{
  "suggestedQuestions": ["3-5 specific follow-up questions the BA should ask NOW based on what was just discussed — very specific to the content"],
  "requirementGaps": ["topics mentioned but not fully defined — be specific about what's missing"],
  "capturedRequirements": [
    {
      "id": "auto-generate like REQ-timestamp-N",
      "text": "requirement statement starting with 'The system shall' or 'The client requires' — concise and unambiguous",
      "type": "Functional | Business Rule | Non-Functional | Integration | Out of Scope",
      "status": "pending",
      "source": "brief quote from transcript that triggered this requirement"
    }
  ],
  "agendaCoverage": [
    { "item": "agenda item exactly as given", "covered": true/false, "summary": "1 sentence if covered" }
  ]
}

Rules:
- Only capture NEW requirements clearly stated or strongly implied in THIS chunk
- Do NOT re-capture requirements already accepted (${acceptedCount} accepted so far)
- suggestedQuestions: max 3, directly actionable right now
- requirementGaps: max 3 most critical
- capturedRequirements: max 5 per cycle — quality over quantity
- agendaCoverage: include ALL agenda items, mark covered=true only if THIS chunk discussed it`
}

function normalizeBAAnalysis(raw: unknown): BALiveAnalysis {
  const r = (raw ?? {}) as Record<string, unknown>
  return {
    suggestedQuestions: ensureStringArray(r.suggestedQuestions),
    requirementGaps: ensureStringArray(r.requirementGaps),
    capturedRequirements: normalizeCapturedReqs(r.capturedRequirements),
    agendaCoverage: normalizeAgendaCoverage(r.agendaCoverage),
  }
}

function normalizeCapturedReqs(raw: unknown): CapturedRequirement[] {
  if (!Array.isArray(raw)) return []
  const VALID_TYPES: RequirementType[] = ['Functional', 'Business Rule', 'Non-Functional', 'Integration', 'Out of Scope']
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>) => ({
      id: String(r.id || crypto.randomUUID()),
      text: String(r.text || ''),
      type: (VALID_TYPES.includes(r.type as RequirementType) ? r.type : 'Functional') as RequirementType,
      status: 'pending' as const,
      source: String(r.source || ''),
    }))
    .filter(r => r.text.trim().length > 0)
}

function normalizeAgendaCoverage(raw: unknown): AgendaItem[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>) => ({
      item: String(r.item || ''),
      covered: Boolean(r.covered),
      summary: r.summary ? String(r.summary) : undefined,
    }))
    .filter(r => r.item.trim().length > 0)
}

function emptyBAAnalysis(agendaItems: string[]): BALiveAnalysis {
  return {
    suggestedQuestions: [],
    requirementGaps: [],
    capturedRequirements: [],
    agendaCoverage: agendaItems.map(item => ({ item, covered: false })),
  }
}

// ── FSD generation ────────────────────────────────────────────────────────────

export async function streamGenerateFSD(
  transcript: string,
  baContext: BAContext,
  acceptedRequirements: CapturedRequirement[],
  onProgress: (msg: string) => void,
): Promise<FSDDocument> {
  if (!isLLMConfigured()) throw new Error('No LLM provider configured. Add an API key in Settings → AI.')

  const systemPrompt = buildFSDSystemPrompt(baContext)
  const userPrompt = buildFSDUserPrompt(transcript, baContext, acceptedRequirements)

  onProgress('Analyzing requirements...')

  let raw = ''
  await streamLLM(
    userPrompt,
    {
      temperature: 0.15,
      maxOutputTokens: 8192,
      jsonMode: true,
      systemInstruction: systemPrompt,
    },
    delta => {
      raw += delta
      if (raw.length % 500 < delta.length) onProgress(`Generating FSD... (${Math.round(raw.length / 100)} chunks)`)
    },
  )

  try {
    return normalizeFSD(tryParseJson(raw), baContext)
  } catch {
    try {
      return normalizeFSD(tryParseJson(repairJson(raw)), baContext)
    } catch (err) {
      throw new Error(`FSD generation failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}

function buildFSDSystemPrompt(ctx: BAContext): string {
  return `You are an expert Business Analyst producing a Functional Specification Document (FSD) for an Indian B2B software project. Follow the Law Partners format: structured sections from Document Control through to requirements and sign-off.

PROJECT CONTEXT:
- Project: ${ctx.projectName || 'Unknown'}
- Client: ${ctx.clientName || 'Unknown'}
- Module: ${ctx.moduleDiscussed || 'Unknown'}

OUTPUT RULES:
- Return ONLY a valid JSON object — no markdown fences, no explanation
- Every requirement must have a unique ID (FR-001, BR-001, NFR-001, IR-001)
- acceptance_criteria: infer from transcript or stated explicitly — never leave empty
- Be concise but complete — this is the official specification
- Stakeholders: include role, primary_goals (what they want to achieve), key_permissions (what they can do in the system), notes (constraints or special considerations)
- solution_architecture: list each major capability/feature area as a row with what it does and demo classification (Configured/Integrated/Simulated/Talk-through)
- Open items: list unresolved questions and gaps that need clarification
- Sign-off table: populate with stakeholder names and roles, leave date and signature blank (to be filled manually)`
}

function buildFSDUserPrompt(
  transcript: string,
  ctx: BAContext,
  acceptedRequirements: CapturedRequirement[],
): string {
  const reqSections = {
    Functional: acceptedRequirements.filter(r => r.type === 'Functional'),
    'Business Rule': acceptedRequirements.filter(r => r.type === 'Business Rule'),
    'Non-Functional': acceptedRequirements.filter(r => r.type === 'Non-Functional'),
    Integration: acceptedRequirements.filter(r => r.type === 'Integration'),
    'Out of Scope': acceptedRequirements.filter(r => r.type === 'Out of Scope'),
  }

  const reqBlock = Object.entries(reqSections)
    .filter(([, reqs]) => reqs.length > 0)
    .map(([type, reqs]) => `${type}:\n${reqs.map(r => `- ${r.text} (source: ${r.source})`).join('\n')}`)
    .join('\n\n')

  return `KNOWN REQUIREMENTS (BA-accepted during session):
${reqBlock || 'No pre-accepted requirements — extract entirely from transcript.'}

PRE-SESSION KNOWN REQUIREMENTS:
${ctx.knownRequirements || 'None provided.'}

FULL REPAIRED TRANSCRIPT:
---
${transcript.slice(0, 180_000)}
---

Generate the FSD JSON using this EXACT structure:
{
  "doc_info": {
    "title": "FSD — [module/feature name]",
    "client": "${ctx.clientName || 'Client'}",
    "prepared_for": "Internal review and client-facing alignment",
    "version": "1.0",
    "date": "${new Date().toLocaleDateString('en-IN')}",
    "prepared_by": "${ctx.projectName ? ctx.projectName + ' / BA' : 'BA / FI MOM'}",
    "status": "Draft"
  },
  "document_history": [
    { "date": "${new Date().toLocaleDateString('en-IN')}", "version": "1.0", "description": "Initial draft", "prepared_by": "BA / FI MOM" }
  ],
  "review_approvals": [
    { "name": "stakeholder name", "role": "role", "review_focus": "what they review", "status_date": "" }
  ],
  "background": "3-5 sentence description of the project context, problem being solved, and why this FSD exists",
  "objectives": [
    "objective 1 — specific measurable goal",
    "objective 2"
  ],
  "definition_of_done": [
    "criterion 1 — what must be true for this module to be considered complete",
    "criterion 2"
  ],
  "scope": {
    "in_scope": ["string — what IS included in this module"],
    "out_of_scope": ["string — what is explicitly out of scope"]
  },
  "assumptions": [
    "assumption 1 — constraint or dependency the solution relies on",
    "assumption 2"
  ],
  "design_principles": [
    "principle 1 — guiding design decision",
    "principle 2"
  ],
  "stakeholders": [
    {
      "name": "string",
      "role": "string",
      "primary_goals": "what this stakeholder wants to achieve",
      "key_permissions": "what they can do in the system",
      "notes": "constraints or special considerations"
    }
  ],
  "solution_architecture": [
    {
      "capability": "capability or feature area name",
      "description": "what it does",
      "demo_notes": "Configured | Integrated | Simulated | Talk-through — with brief explanation"
    }
  ],
  "functional_requirements": [
    {
      "id": "FR-001",
      "description": "The system shall / The client requires — clear and testable",
      "acceptance_criteria": ["criterion 1", "criterion 2"],
      "priority": "High | Medium | Low"
    }
  ],
  "business_rules": [
    {
      "id": "BR-001",
      "description": "Business rule statement",
      "acceptance_criteria": ["criterion"],
      "priority": "High | Medium | Low"
    }
  ],
  "non_functional_requirements": [
    {
      "id": "NFR-001",
      "description": "Performance / security / scalability requirement",
      "acceptance_criteria": ["measurable criterion"],
      "priority": "High | Medium | Low"
    }
  ],
  "integration_requirements": [
    {
      "id": "IR-001",
      "description": "Integration point / API / system connection requirement",
      "acceptance_criteria": ["criterion"],
      "priority": "High | Medium | Low"
    }
  ],
  "open_items": [
    {
      "id": "OI-001",
      "item": "Unresolved question or gap",
      "raised_by": "person name or 'Team' or 'BA'",
      "priority": "High | Medium | Low"
    }
  ],
  "sign_off": [
    { "name": "stakeholder name", "role": "role", "date": "", "signature": "" }
  ]
}`
}

function normalizeFSD(raw: unknown, ctx: BAContext): FSDDocument {
  const r = (raw ?? {}) as Record<string, unknown>
  const docInfo = (r.doc_info ?? {}) as Record<string, unknown>
  const scope = (r.scope ?? {}) as Record<string, unknown>

  return {
    docInfo: {
      title: String(docInfo.title || `FSD — ${ctx.moduleDiscussed || ctx.projectName || 'Untitled'}`),
      client: String(docInfo.client || ctx.clientName || ''),
      preparedFor: String(docInfo.prepared_for || 'Internal review'),
      version: String(docInfo.version || '1.0'),
      date: String(docInfo.date || new Date().toLocaleDateString('en-IN')),
      preparedBy: String(docInfo.prepared_by || 'BA / FI MOM'),
      status: String(docInfo.status || 'Draft'),
    },
    documentHistory: normalizeDocumentHistory(r.document_history),
    reviewApprovals: normalizeReviewApprovals(r.review_approvals),
    background: String(r.background || r.project_overview || ''),
    objectives: ensureStringArray(r.objectives),
    definitionOfDone: ensureStringArray(r.definition_of_done),
    scope: {
      inScope: ensureStringArray(scope.in_scope),
      outOfScope: ensureStringArray(scope.out_of_scope),
    },
    assumptions: ensureStringArray(r.assumptions),
    designPrinciples: ensureStringArray(r.design_principles),
    stakeholders: normalizeStakeholders(r.stakeholders),
    solutionArchitecture: normalizeSolutionArchitecture(r.solution_architecture),
    functionalRequirements: normalizeFSDReqs(r.functional_requirements, 'FR'),
    businessRules: normalizeFSDReqs(r.business_rules, 'BR'),
    nonFunctionalRequirements: normalizeFSDReqs(r.non_functional_requirements, 'NFR'),
    integrationRequirements: normalizeFSDReqs(r.integration_requirements, 'IR'),
    openItems: normalizeOpenItems(r.open_items),
    signOff: normalizeSignOff(r.sign_off),
  }
}

function normalizeFSDReqs(raw: unknown, prefix: string): FSDRequirement[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>, i) => ({
      id: String(r.id || `${prefix}-${String(i + 1).padStart(3, '0')}`),
      description: String(r.description || ''),
      acceptanceCriteria: ensureStringArray(r.acceptance_criteria),
      priority: (['High', 'Medium', 'Low'].includes(String(r.priority)) ? r.priority : 'Medium') as 'High' | 'Medium' | 'Low',
    }))
    .filter(r => r.description.trim().length > 0)
}

function normalizeStakeholders(raw: unknown) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>) => ({
      name: String(r.name || ''),
      role: String(r.role || ''),
      primaryGoals: String(r.primary_goals || r.responsibility || ''),
      keyPermissions: String(r.key_permissions || ''),
      notes: String(r.notes || ''),
    }))
    .filter(r => r.name.trim().length > 0)
}

function normalizeDocumentHistory(raw: unknown) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>) => ({
      date: String(r.date || ''),
      version: String(r.version || ''),
      description: String(r.description || ''),
      preparedBy: String(r.prepared_by || ''),
    }))
    .filter(r => r.date.trim().length > 0 || r.description.trim().length > 0)
}

function normalizeReviewApprovals(raw: unknown) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>) => ({
      name: String(r.name || ''),
      role: String(r.role || ''),
      reviewFocus: String(r.review_focus || ''),
      statusDate: String(r.status_date || ''),
    }))
    .filter(r => r.name.trim().length > 0)
}

function normalizeSolutionArchitecture(raw: unknown) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>) => ({
      capability: String(r.capability || ''),
      description: String(r.description || ''),
      demoNotes: String(r.demo_notes || ''),
    }))
    .filter(r => r.capability.trim().length > 0)
}

function normalizeOpenItems(raw: unknown) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>, i) => ({
      id: String(r.id || `OI-${String(i + 1).padStart(3, '0')}`),
      item: String(r.item || ''),
      raisedBy: String(r.raised_by || ''),
      priority: (['High', 'Medium', 'Low'].includes(String(r.priority)) ? r.priority : 'Medium') as 'High' | 'Medium' | 'Low',
    }))
    .filter(r => r.item.trim().length > 0)
}

function normalizeSignOff(raw: unknown) {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>) => ({
      name: String(r.name || ''),
      role: String(r.role || ''),
      date: String(r.date || ''),
      signature: String(r.signature || ''),
    }))
    .filter(r => r.name.trim().length > 0)
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function ensureStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map(item => String(item)).filter(s => s.trim().length > 0)
}

function tryParseJson(text: string): unknown {
  const t = text.trim()
  try { return JSON.parse(t) } catch { /* continue */ }
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try { return JSON.parse(t.slice(start, end + 1)) } catch { /* continue */ }
  }
  throw new Error('JSON parse failed')
}

function repairJson(text: string): string {
  const start = text.indexOf('{')
  if (start < 0) return text
  let depth = 0
  let end = start
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') { depth--; if (depth === 0) { end = i; break } }
  }
  return text.slice(start, end + 1)
}
