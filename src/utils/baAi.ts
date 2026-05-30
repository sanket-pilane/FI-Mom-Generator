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

export type DemoClassification =
  | 'Configured'
  | 'Integrated'
  | 'Simulated'
  | 'Talk-through'
  | string

export interface FSDDemoLegendEntry {
  label: DemoClassification
  description: string
}

export interface FSDEntity {
  name: string
  description: string
}

export interface FSDStage {
  name: string
  purpose: string
  typicalOwner: string
  entryTriggers: string
  exitCriteria: string
  defaultSla: string
  nextActionExamples: string
}

export interface FSDNextActionRule {
  trigger: string
  condition: string
  nextAction: string
  owner: string
  due: string
  rationale: string
}

export interface FSDWorkflow {
  stages: FSDStage[]
  allowedTransitions: string[]
  nextActionTypes: string[]
  nextActionRules: FSDNextActionRule[]
  stagnationRules: string[]
}

export interface FSDScenarioDemoRow {
  capability: string
  classification: DemoClassification
}

export interface FSDScenario {
  id: string
  title: string
  objective: string
  actors: string
  preconditions?: string[]
  pathFlow: string[]
  governanceControls: string[]
  demoClassification: FSDScenarioDemoRow[]
}

export interface FSDIntegration {
  name: string
  purpose: string
  dataExchanged: string
  demoApproach: DemoClassification
  keyNotes: string
}

export interface FSDDataModelGroup {
  entity: string
  fields: string[]
}

export interface FSDWorkbenchComponent {
  component: string
  description: string
  stageBehaviour: string
}

export interface FSDUx {
  layoutPrinciples: string[]
  workbenchComponents: FSDWorkbenchComponent[]
  accessibilityNotes: string[]
}

export interface FSDKpi {
  name: string
  definition: string
  target: string
  actionWhenBreached: string
}

export interface FSDReporting {
  operationalDashboard: string[]
  capacityDashboard: string[]
  marketingAttribution?: string[]
  kpis: FSDKpi[]
}

export interface FSDEvaluationCriterion {
  criterion: string
  evidence: string
  whereToSee: string
}

export interface FSDDemoPlan {
  sampleData: string[]
  walkthrough: string[]
  evaluationMapping: FSDEvaluationCriterion[]
}

export interface FSDClosure {
  risks: string[]
  openQuestions: string[]
  nextSteps: string[]
}

export interface FSDRequirement {
  id: string
  description: string
  acceptanceCriteria: string[]
  priority: string
  scenario?: string
  demoClassification?: DemoClassification
  notes?: string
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
  openItems: Array<{ id: string; item: string; raisedBy: string; priority: string }>
  signOff: Array<{ name: string; role: string; date: string; signature: string }>
  demoClassificationLegend?: FSDDemoLegendEntry[]
  entities?: FSDEntity[]
  workflow?: FSDWorkflow
  scenarios?: FSDScenario[]
  integrationInventory?: FSDIntegration[]
  dataModel?: FSDDataModelGroup[]
  ux?: FSDUx
  reporting?: FSDReporting
  demoPlan?: FSDDemoPlan
  closure?: FSDClosure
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
      "source": "brief quote from transcript that triggered this requirement",
      "priority": "Must | Should | Could | Won't",
      "confidence": 0.85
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
- agendaCoverage: include ALL agenda items, mark covered=true only if THIS chunk discussed it
- priority: assign MoSCoW priority based on stakeholder emphasis ("must have", "nice to have", etc.)
- confidence: 0.0–1.0 score of how certain this is an actual requirement vs general discussion`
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
    .map((r: Record<string, unknown>) => {
      const VALID_PRIORITIES = ['Must', 'Should', 'Could', "Won't"] as const
      const rawPriority = String(r.priority || '')
      const priority = VALID_PRIORITIES.includes(rawPriority as typeof VALID_PRIORITIES[number])
        ? (rawPriority as typeof VALID_PRIORITIES[number])
        : undefined
      const rawConf = Number(r.confidence)
      const confidence = isFinite(rawConf) && rawConf >= 0 && rawConf <= 1 ? rawConf : undefined
      return {
        id: String(r.id || crypto.randomUUID()),
        text: String(r.text || ''),
        type: (VALID_TYPES.includes(r.type as RequirementType) ? r.type : 'Functional') as RequirementType,
        status: 'pending' as const,
        source: String(r.source || ''),
        ...(priority ? { priority } : {}),
        ...(confidence != null ? { confidence } : {}),
      }
    })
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

// ── BRD generation ────────────────────────────────────────────────────────────

const FSD_SYSTEM_PROMPT = `You are a senior business analyst producing a Business Requirements Document (BRD) for a vendor demo or prototype. You write decision-grade specifications: precise, governed, and focused on what will actually be demonstrated — not generic CRM features.

Output a SINGLE valid JSON object that matches the FSDDocument TypeScript schema provided in the user message. No prose, no markdown, no code fences — JSON only.

Style rules:
- Be specific. "Configured: stage layouts, key fields, activity timeline." beats "CRM workflow."
- Every capability/scenario/requirement must carry a demoClassification value from: "Configured", "Integrated", "Simulated", "Talk-through", or a combination like "Integrated / Simulated".
- Functional requirements use MoSCoW priority values: Must / Should / Could / Won't.
- Stages must enforce governance: entry triggers AND exit criteria explicitly stated.
- Next Action rules must be explainable — each rule has a user-facing rationale.
- Scenarios must include: Objective, Actors, Preconditions (when relevant), Path Flow as numbered steps, Governance & Controls, and a per-capability demo classification table.
- KPIs must include a target/threshold AND the action taken when breached.
- Don't invent vendor names unless the user supplies them. Use placeholders like "(target system)" if needed.
- Don't promise features that depend on a vendor roadmap. Everything described must be deliverable using current platform capabilities.
If the user's input is thin, fill gaps with realistic, conservative defaults consistent with the domain implied by their brief. Mark anything genuinely unknown in closure.openQuestions.`

const FEW_SHOT_SCENARIO = `{
  "id": "S4",
  "title": "Telephony Embedded in Workflow",
  "objective": "Demonstrate CRM-embedded telephony: screen pop, contact/enquiry create/update, transfers, presence, call logging, recordings/transcripts, and outcomes driving workflow.",
  "actors": "CCS, EL, System, Telephony provider",
  "preconditions": ["Telephony integration is connected OR simulated with realistic UI elements."],
  "pathFlow": [
    "Inbound call arrives to CCS queue; CRM shows screen pop with matched client/enquiry (or prompts create).",
    "CCS captures call outcome (e.g., eligible, needs conference) and selects an outcome code.",
    "System logs call metadata automatically against enquiry, including direction, duration, queue, agent, and outcome.",
    "CCS performs a warm transfer to an available EL; presence/availability is visible within the CRM.",
    "EL receives call in CRM, reviews enquiry context, and continues conversation without leaving the CRM.",
    "Recording and transcript are accessible from the enquiry timeline; system generates call summary and proposes next actions."
  ],
  "governanceControls": [
    "Call outcome codes map to next-action rules and may trigger stage movement.",
    "Transfers must be tracked with a chain-of-custody (who transferred to whom, when).",
    "Recording access is permissioned; retention and storage approach is explained."
  ],
  "demoClassification": [
    { "capability": "Embedded softphone and screen pop", "classification": "Integrated / Simulated" },
    { "capability": "Automatic call logging to enquiry", "classification": "Integrated / Simulated" },
    { "capability": "Warm/blind transfer and presence", "classification": "Integrated / Talk-through" },
    { "capability": "Recordings/transcripts and summaries", "classification": "Simulated / Integrated" }
  ]
}`

export async function streamGenerateFSD(
  transcript: string,
  baContext: BAContext,
  acceptedRequirements: CapturedRequirement[],
  onProgress: (msg: string) => void,
): Promise<FSDDocument> {
  if (!isLLMConfigured()) throw new Error('No LLM provider configured. Add an API key in Settings → AI.')

  const cleanedTranscript = cleanTranscriptForLLM(transcript)
  const today = new Date().toLocaleDateString('en-IN')

  // ── Stage 1: Extract & classify requirements ────────────────────────────────
  onProgress('Stage 1/3: Extracting requirements...')
  const stage1Prompt = buildFSDStage1Prompt(cleanedTranscript, baContext, acceptedRequirements, today)
  let stage1Raw = ''
  await streamLLM(stage1Prompt, { temperature: 0.15, maxOutputTokens: 8192, jsonMode: true, systemInstruction: FSD_SYSTEM_PROMPT }, delta => {
    stage1Raw += delta
    if (stage1Raw.length % 400 < delta.length) onProgress(`Stage 1/3: Extracting... (${Math.round(stage1Raw.length / 100)} chunks)`)
  })
  const stage1 = safeParseFSD(stage1Raw)

  // ── Stage 2: Scenarios + workflow ───────────────────────────────────────────
  onProgress('Stage 2/3: Generating scenarios & workflow...')
  const stage2Prompt = buildFSDStage2Prompt(cleanedTranscript, baContext, stage1, today)
  let stage2Raw = ''
  await streamLLM(stage2Prompt, { temperature: 0.15, maxOutputTokens: 8192, jsonMode: true, systemInstruction: FSD_SYSTEM_PROMPT }, delta => {
    stage2Raw += delta
    if (stage2Raw.length % 400 < delta.length) onProgress(`Stage 2/3: Scenarios... (${Math.round(stage2Raw.length / 100)} chunks)`)
  })
  const stage2 = safeParseFSD(stage2Raw)

  // ── Stage 3: Data model, UX, reporting, demo plan, closure ──────────────────
  onProgress('Stage 3/3: Generating data model, UX & closure...')
  const stage3Prompt = buildFSDStage3Prompt(cleanedTranscript, baContext, stage1, stage2, today)
  let stage3Raw = ''
  await streamLLM(stage3Prompt, { temperature: 0.15, maxOutputTokens: 8192, jsonMode: true, systemInstruction: FSD_SYSTEM_PROMPT }, delta => {
    stage3Raw += delta
    if (stage3Raw.length % 400 < delta.length) onProgress(`Stage 3/3: Finalizing... (${Math.round(stage3Raw.length / 100)} chunks)`)
  })
  const stage3 = safeParseFSD(stage3Raw)

  // ── Merge all stages ───────────────────────────────────────────────────────
  onProgress('Assembling final document...')
  const merged = { ...stage1, ...stage2, ...stage3 }
  return normalizeFSD(merged, baContext)
}

function safeParseFSD(raw: string): Record<string, unknown> {
  try { return tryParseJson(raw) as Record<string, unknown> } catch {
    try { return tryParseJson(repairJson(raw)) as Record<string, unknown> } catch {
      return {}
    }
  }
}

export function buildFSDUserPrompt(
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

  const today = new Date().toLocaleDateString('en-IN')

  return `Generate a BRD for the following engagement.

Context / brief:
Project: ${ctx.projectName}
Client: ${ctx.clientName}
Module: ${ctx.moduleDiscussed}
Known background: ${ctx.knownRequirements || 'None'}

BA-accepted requirements:
${reqBlock || 'No pre-accepted requirements — extract entirely from transcript.'}

Transcript excerpt:
---
${cleanTranscriptForLLM(transcript).slice(0, 120000)}
---

Document metadata:
- Title: BRD — ${ctx.moduleDiscussed || ctx.projectName}
- Client: ${ctx.clientName}
- Prepared for: Internal review and client-facing alignment
- Version: 1.0
- Date: ${today}
- Prepared by: ${ctx.projectName ? ctx.projectName + ' / BA' : 'BA / Meeting 360'}
- Status: Draft

Produce a JSON object conforming to this TypeScript schema:

interface FSDDocument {
  docInfo: { title: string; client: string; preparedFor: string; version: string; date: string; preparedBy: string; status: string }
  documentHistory: Array<{ date: string; version: string; description: string; preparedBy: string }>
  reviewApprovals: Array<{ name: string; role: string; reviewFocus: string; statusDate: string }>
  background: string
  objectives: string[]
  definitionOfDone: string[]
  scope: { inScope: string[]; outOfScope: string[] }
  assumptions: string[]
  designPrinciples: string[]
  stakeholders: Array<{ name: string; role: string; primaryGoals: string; keyPermissions: string; notes: string }>
  solutionArchitecture: Array<{ capability: string; description: string; demoNotes: string }>
  demoClassificationLegend: Array<{ label: string; description: string }>
  entities: Array<{ name: string; description: string }>
  workflow: {
    stages: Array<{ name: string; purpose: string; typicalOwner: string; entryTriggers: string; exitCriteria: string; defaultSla: string; nextActionExamples: string }>
    allowedTransitions: string[]
    nextActionTypes: string[]
    nextActionRules: Array<{ trigger: string; condition: string; nextAction: string; owner: string; due: string; rationale: string }>
    stagnationRules: string[]
  }
  scenarios: Array<{
    id: string; title: string; objective: string; actors: string; preconditions?: string[]
    pathFlow: string[]; governanceControls: string[]
    demoClassification: Array<{ capability: string; classification: string }>
  }>
  functionalRequirements: Array<{ id: string; description: string; priority: string; acceptanceCriteria: string[]; scenario?: string; demoClassification?: string; notes?: string }>
  businessRules: Array<{ id: string; description: string; priority: string; acceptanceCriteria: string[]; scenario?: string; demoClassification?: string; notes?: string }>
  nonFunctionalRequirements: Array<{ id: string; description: string; priority: string; acceptanceCriteria: string[]; scenario?: string; demoClassification?: string; notes?: string }>
  integrationRequirements: Array<{ id: string; description: string; priority: string; acceptanceCriteria: string[]; scenario?: string; demoClassification?: string; notes?: string }>
  integrationInventory: Array<{ name: string; purpose: string; dataExchanged: string; demoApproach: string; keyNotes: string }>
  dataModel: Array<{ entity: string; fields: string[] }>
  ux: { layoutPrinciples: string[]; workbenchComponents: Array<{ component: string; description: string; stageBehaviour: string }>; accessibilityNotes: string[] }
  reporting: { operationalDashboard: string[]; capacityDashboard: string[]; marketingAttribution?: string[]; kpis: Array<{ name: string; definition: string; target: string; actionWhenBreached: string }> }
  demoPlan: { sampleData: string[]; walkthrough: string[]; evaluationMapping: Array<{ criterion: string; evidence: string; whereToSee: string }> }
  closure: { risks: string[]; openQuestions: string[]; nextSteps: string[] }
  openItems: Array<{ id: string; item: string; raisedBy: string; priority: string }>
  signOff: Array<{ name: string; role: string; date: string; signature: string }>
}

Required content rules:
1. docInfo, background, objectives (>= 3), definitionOfDone (>= 3), scope must be populated.
2. demoClassificationLegend must list all four terms (Configured/Integrated/Simulated/Talk-through) with definitions.
3. stakeholders: at least 3 distinct roles.
4. solutionArchitecture: >= 5 rows.
5. entities: >= 5 core domain objects.
6. workflow.stages: >= 4 stages, all 7 columns populated.
7. workflow.nextActionRules: >= 5 rules.
8. scenarios: >= 6 scenarios covering the full lifecycle. Each scenario.id is "S{n}". Each must have a demoClassification table.
9. functionalRequirements: >= 15 FRs. Each must reference at least one scenario id and a demoClassification.
10. integrationInventory: >= 3 integrations.
11. dataModel: one group per entity.
12. ux.workbenchComponents: >= 5 components.
13. reporting.kpis: >= 4 KPIs with target + actionWhenBreached.
14. demoPlan.walkthrough: numbered narrative calling scenarios by id.
15. demoPlan.evaluationMapping: criterion weights sum to 100%.
16. closure: risks (>= 3), openQuestions (>= 3), nextSteps (>= 3).

Few-shot scenario example (match this level of specificity):
${FEW_SHOT_SCENARIO}

Output JSON only.`
}

function buildFSDStage1Prompt(transcript: string, ctx: BAContext, acceptedRequirements: CapturedRequirement[], today: string): string {
  const reqBlock = Object.entries({
    Functional: acceptedRequirements.filter(r => r.type === 'Functional'),
    'Business Rule': acceptedRequirements.filter(r => r.type === 'Business Rule'),
    'Non-Functional': acceptedRequirements.filter(r => r.type === 'Non-Functional'),
    Integration: acceptedRequirements.filter(r => r.type === 'Integration'),
    'Out of Scope': acceptedRequirements.filter(r => r.type === 'Out of Scope'),
  }).filter(([, reqs]) => reqs.length > 0)
   .map(([type, reqs]) => `${type}:\n${reqs.map(r => `- ${r.text} (source: ${r.source})`).join('\n')}`)
   .join('\n\n')

  return `Stage 1: Extract requirements, stakeholders, scope, and document metadata for a BRD.

Context: Project=${ctx.projectName}, Client=${ctx.clientName}, Module=${ctx.moduleDiscussed}
Known background: ${ctx.knownRequirements || 'None'}
Date: ${today}

BA-accepted requirements:
${reqBlock || 'Extract entirely from transcript.'}

Transcript:
---
${transcript.slice(0, 80000)}
---

Return JSON with ONLY these keys:
{
  "docInfo": { "title": "", "client": "", "preparedFor": "", "version": "1.0", "date": "${today}", "preparedBy": "", "status": "Draft" },
  "documentHistory": [{ "date": "", "version": "", "description": "", "preparedBy": "" }],
  "reviewApprovals": [{ "name": "", "role": "", "reviewFocus": "", "statusDate": "" }],
  "background": "",
  "objectives": ["string"],
  "definitionOfDone": ["string"],
  "scope": { "inScope": ["string"], "outOfScope": ["string"] },
  "assumptions": ["string"],
  "designPrinciples": ["string"],
  "stakeholders": [{ "name": "", "role": "", "primaryGoals": "", "keyPermissions": "", "notes": "" }],
  "solutionArchitecture": [{ "capability": "", "description": "", "demoNotes": "" }],
  "demoClassificationLegend": [{ "label": "", "description": "" }],
  "functionalRequirements": [{ "id": "", "description": "", "priority": "", "acceptanceCriteria": ["string"], "scenario": "", "demoClassification": "" }],
  "businessRules": [{ "id": "", "description": "", "priority": "", "acceptanceCriteria": ["string"] }],
  "nonFunctionalRequirements": [{ "id": "", "description": "", "priority": "", "acceptanceCriteria": ["string"] }],
  "integrationRequirements": [{ "id": "", "description": "", "priority": "", "acceptanceCriteria": ["string"] }]
}

Rules: objectives >= 3, stakeholders >= 3, solutionArchitecture >= 5, functionalRequirements >= 15.`
}

function buildFSDStage2Prompt(transcript: string, ctx: BAContext, stage1: Record<string, unknown>, today: string): string {
  const reqSummary = Array.isArray(stage1.functionalRequirements)
    ? (stage1.functionalRequirements as Array<Record<string, unknown>>).slice(0, 10).map((r, i) => `FR-${i+1}: ${r.description}`).join('\n')
    : 'See stage 1 output'

  return `Stage 2: Generate scenarios, workflow stages, entities, and integration inventory for a BRD.

Context: Project=${ctx.projectName}, Client=${ctx.clientName}, Module=${ctx.moduleDiscussed}
Date: ${today}

Functional requirements from Stage 1:
${reqSummary}

Transcript excerpt:
---
${transcript.slice(0, 40000)}
---

Return JSON with ONLY these keys:
{
  "entities": [{ "name": "", "description": "" }],
  "workflow": {
    "stages": [{ "name": "", "purpose": "", "typicalOwner": "", "entryTriggers": "", "exitCriteria": "", "defaultSla": "", "nextActionExamples": "" }],
    "allowedTransitions": ["string"],
    "nextActionTypes": ["string"],
    "nextActionRules": [{ "trigger": "", "condition": "", "nextAction": "", "owner": "", "due": "", "rationale": "" }],
    "stagnationRules": ["string"]
  },
  "scenarios": [{ "id": "S1", "title": "", "objective": "", "actors": "", "preconditions": ["string"], "pathFlow": ["string"], "governanceControls": ["string"], "demoClassification": [{ "capability": "", "classification": "" }] }],
  "integrationInventory": [{ "name": "", "purpose": "", "dataExchanged": "", "demoApproach": "", "keyNotes": "" }]
}

Rules: entities >= 5, workflow.stages >= 4, workflow.nextActionRules >= 5, scenarios >= 6, integrationInventory >= 3.`
}

function buildFSDStage3Prompt(transcript: string, ctx: BAContext, _stage1: Record<string, unknown>, stage2: Record<string, unknown>, today: string): string {
  const scenarioIds = Array.isArray(stage2.scenarios)
    ? (stage2.scenarios as Array<Record<string, unknown>>).map(s => s.id).join(', ')
    : 'S1-S6'

  return `Stage 3: Generate data model, UX, reporting, demo plan, open items, sign-off, and closure for a BRD.

Context: Project=${ctx.projectName}, Client=${ctx.clientName}, Module=${ctx.moduleDiscussed}
Date: ${today}
Scenario IDs from Stage 2: ${scenarioIds}

Transcript excerpt:
---
${transcript.slice(0, 30000)}
---

Return JSON with ONLY these keys:
{
  "dataModel": [{ "entity": "", "fields": ["string"] }],
  "ux": {
    "layoutPrinciples": ["string"],
    "workbenchComponents": [{ "component": "", "description": "", "stageBehaviour": "" }],
    "accessibilityNotes": ["string"]
  },
  "reporting": {
    "operationalDashboard": ["string"],
    "capacityDashboard": ["string"],
    "kpis": [{ "name": "", "definition": "", "target": "", "actionWhenBreached": "" }]
  },
  "demoPlan": {
    "sampleData": ["string"],
    "walkthrough": ["string"],
    "evaluationMapping": [{ "criterion": "", "evidence": "", "whereToSee": "" }]
  },
  "closure": { "risks": ["string"], "openQuestions": ["string"], "nextSteps": ["string"] },
  "openItems": [{ "id": "", "item": "", "raisedBy": "", "priority": "" }],
  "signOff": [{ "name": "", "role": "", "date": "", "signature": "" }]
}

Rules: dataModel >= 1 per entity from Stage 2, ux.workbenchComponents >= 5, reporting.kpis >= 4 with target + actionWhenBreached, demoPlan.walkthrough references scenario IDs, closure: risks >= 3, openQuestions >= 3, nextSteps >= 3.`
}

function normalizeFSD(raw: unknown, ctx: BAContext): FSDDocument {
  const r = (raw ?? {}) as Record<string, unknown>
  const docInfo = (r.docInfo ?? r.doc_info ?? {}) as Record<string, unknown>
  const scope = (r.scope ?? {}) as Record<string, unknown>

  const demoClassificationLegend = normalizeDemoLegend(r.demoClassificationLegend ?? r.demo_classification_legend)
  const entities = normalizeEntities(r.entities)
  const workflow = normalizeWorkflow(r.workflow)
  const scenarios = normalizeScenarios(r.scenarios)
  const integrationInventory = normalizeIntegrationInventory(r.integrationInventory ?? r.integration_inventory)
  const dataModel = normalizeDataModel(r.dataModel ?? r.data_model)
  const ux = normalizeUx(r.ux)
  const reporting = normalizeReporting(r.reporting)
  const demoPlan = normalizeDemoPlan(r.demoPlan ?? r.demo_plan)
  const closure = normalizeClosure(r.closure)

  return {
    docInfo: {
      title: String(docInfo.title || `BRD — ${ctx.moduleDiscussed || ctx.projectName || 'Untitled'}`),
      client: String(docInfo.client || ctx.clientName || ''),
      preparedFor: String(docInfo.preparedFor || docInfo.prepared_for || 'Internal review'),
      version: String(docInfo.version || '1.0'),
      date: String(docInfo.date || new Date().toLocaleDateString('en-IN')),
      preparedBy: String(docInfo.preparedBy || docInfo.prepared_by || 'BA / Meeting 360'),
      status: String(docInfo.status || 'Draft'),
    },
    documentHistory: normalizeDocumentHistory(r.documentHistory ?? r.document_history),
    reviewApprovals: normalizeReviewApprovals(r.reviewApprovals ?? r.review_approvals),
    background: String(r.background || r.project_overview || ''),
    objectives: ensureStringArray(r.objectives),
    definitionOfDone: ensureStringArray(r.definitionOfDone ?? r.definition_of_done),
    scope: {
      inScope: ensureStringArray((scope as Record<string, unknown>).inScope ?? (scope as Record<string, unknown>).in_scope),
      outOfScope: ensureStringArray((scope as Record<string, unknown>).outOfScope ?? (scope as Record<string, unknown>).out_of_scope),
    },
    assumptions: ensureStringArray(r.assumptions),
    designPrinciples: ensureStringArray(r.designPrinciples ?? r.design_principles),
    stakeholders: normalizeStakeholders(r.stakeholders),
    solutionArchitecture: normalizeSolutionArchitecture(r.solutionArchitecture ?? r.solution_architecture),
    functionalRequirements: normalizeFSDReqs(r.functionalRequirements ?? r.functional_requirements, 'FR'),
    businessRules: normalizeFSDReqs(r.businessRules ?? r.business_rules, 'BR'),
    nonFunctionalRequirements: normalizeFSDReqs(r.nonFunctionalRequirements ?? r.non_functional_requirements, 'NFR'),
    integrationRequirements: normalizeFSDReqs(r.integrationRequirements ?? r.integration_requirements, 'IR'),
    openItems: normalizeOpenItems(r.openItems ?? r.open_items),
    signOff: normalizeSignOff(r.signOff ?? r.sign_off),
    ...(demoClassificationLegend ? { demoClassificationLegend } : {}),
    ...(entities ? { entities } : {}),
    ...(workflow ? { workflow } : {}),
    ...(scenarios ? { scenarios } : {}),
    ...(integrationInventory ? { integrationInventory } : {}),
    ...(dataModel ? { dataModel } : {}),
    ...(ux ? { ux } : {}),
    ...(reporting ? { reporting } : {}),
    ...(demoPlan ? { demoPlan } : {}),
    ...(closure ? { closure } : {}),
  }
}

function normalizeFSDReqs(raw: unknown, prefix: string): FSDRequirement[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(r => r && typeof r === 'object')
    .map((r: Record<string, unknown>, i) => ({
      id: String(r.id || `${prefix}-${String(i + 1).padStart(3, '0')}`),
      description: String(r.description || ''),
      acceptanceCriteria: ensureStringArray(r.acceptanceCriteria || r.acceptance_criteria),
      priority: String(r.priority || 'Should'),
      ...(r.scenario ? { scenario: String(r.scenario) } : {}),
      ...(r.demoClassification || r.demo_classification ? { demoClassification: String(r.demoClassification || r.demo_classification) } : {}),
      ...(r.notes ? { notes: String(r.notes) } : {}),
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
      primaryGoals: String(r.primaryGoals || r.primary_goals || r.responsibility || ''),
      keyPermissions: String(r.keyPermissions || r.key_permissions || ''),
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
      preparedBy: String(r.preparedBy || r.prepared_by || ''),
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
      reviewFocus: String(r.reviewFocus || r.review_focus || ''),
      statusDate: String(r.statusDate || r.status_date || ''),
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
      demoNotes: String(r.demoNotes || r.demo_notes || ''),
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
      raisedBy: String(r.raisedBy || r.raised_by || ''),
      priority: String(r.priority || 'Medium'),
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

function normalizeDemoLegend(raw: unknown): FSDDemoLegendEntry[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  return raw.filter(r => r && typeof r === 'object').map((r: Record<string, unknown>) => ({
    label: String(r.label || ''),
    description: String(r.description || ''),
  })).filter(r => r.label.length > 0)
}

function normalizeEntities(raw: unknown): FSDEntity[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  return raw.filter(r => r && typeof r === 'object').map((r: Record<string, unknown>) => ({
    name: String(r.name || ''),
    description: String(r.description || ''),
  })).filter(r => r.name.length > 0)
}

function normalizeWorkflow(raw: unknown): FSDWorkflow | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const stages: FSDStage[] = Array.isArray(r.stages)
    ? r.stages.filter((s: unknown) => s && typeof s === 'object').map((s: Record<string, unknown>) => ({
        name: String(s.name || ''),
        purpose: String(s.purpose || ''),
        typicalOwner: String(s.typicalOwner || s.typical_owner || ''),
        entryTriggers: String(s.entryTriggers || s.entry_triggers || ''),
        exitCriteria: String(s.exitCriteria || s.exit_criteria || ''),
        defaultSla: String(s.defaultSla || s.default_sla || ''),
        nextActionExamples: String(s.nextActionExamples || s.next_action_examples || ''),
      }))
    : []
  const rules: FSDNextActionRule[] = Array.isArray(r.nextActionRules || r.next_action_rules)
    ? ((r.nextActionRules || r.next_action_rules) as unknown[]).filter((x: unknown) => x && typeof x === 'object').map((x: unknown) => { const xr = x as Record<string, unknown>; return ({
        trigger: String(xr.trigger || ''),
        condition: String(xr.condition || ''),
        nextAction: String(xr.nextAction || xr.next_action || ''),
        owner: String(xr.owner || ''),
        due: String(xr.due || ''),
        rationale: String(xr.rationale || ''),
      })})
    : []
  return {
    stages,
    allowedTransitions: ensureStringArray(r.allowedTransitions || r.allowed_transitions),
    nextActionTypes: ensureStringArray(r.nextActionTypes || r.next_action_types),
    nextActionRules: rules,
    stagnationRules: ensureStringArray(r.stagnationRules || r.stagnation_rules),
  }
}

function normalizeScenarios(raw: unknown): FSDScenario[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  return raw.filter(r => r && typeof r === 'object').map((r: Record<string, unknown>) => ({
    id: String(r.id || ''),
    title: String(r.title || ''),
    objective: String(r.objective || ''),
    actors: String(r.actors || ''),
    preconditions: Array.isArray(r.preconditions) ? ensureStringArray(r.preconditions) : undefined,
    pathFlow: ensureStringArray(r.pathFlow || r.path_flow),
    governanceControls: ensureStringArray(r.governanceControls || r.governance_controls),
    demoClassification: Array.isArray(r.demoClassification || r.demo_classification)
      ? ((r.demoClassification || r.demo_classification) as unknown[]).filter((x: unknown) => x && typeof x === 'object').map((x: unknown) => { const xr = x as Record<string, unknown>; return ({ capability: String(xr.capability || ''), classification: String(xr.classification || '') })})
      : [],
  })).filter(r => r.id.length > 0)
}

function normalizeIntegrationInventory(raw: unknown): FSDIntegration[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  return raw.filter(r => r && typeof r === 'object').map((r: Record<string, unknown>) => ({
    name: String(r.name || ''),
    purpose: String(r.purpose || ''),
    dataExchanged: String(r.dataExchanged || r.data_exchanged || ''),
    demoApproach: String(r.demoApproach || r.demo_approach || ''),
    keyNotes: String(r.keyNotes || r.key_notes || ''),
  })).filter(r => r.name.length > 0)
}

function normalizeDataModel(raw: unknown): FSDDataModelGroup[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  return raw.filter(r => r && typeof r === 'object').map((r: Record<string, unknown>) => ({
    entity: String(r.entity || ''),
    fields: ensureStringArray(r.fields),
  })).filter(r => r.entity.length > 0)
}

function normalizeUx(raw: unknown): FSDUx | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const components: FSDWorkbenchComponent[] = Array.isArray(r.workbenchComponents || r.workbench_components)
    ? ((r.workbenchComponents || r.workbench_components) as unknown[]).filter((x: unknown) => x && typeof x === 'object').map((x: unknown) => { const xr = x as Record<string, unknown>; return ({
        component: String(xr.component || ''),
        description: String(xr.description || ''),
        stageBehaviour: String(xr.stageBehaviour || xr.stage_behaviour || ''),
      })})
    : []
  return {
    layoutPrinciples: ensureStringArray(r.layoutPrinciples || r.layout_principles),
    workbenchComponents: components,
    accessibilityNotes: ensureStringArray(r.accessibilityNotes || r.accessibility_notes),
  }
}

function normalizeReporting(raw: unknown): FSDReporting | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const kpis: FSDKpi[] = Array.isArray(r.kpis)
    ? (r.kpis as unknown[]).filter((x: unknown) => x && typeof x === 'object').map((x: unknown) => { const xr = x as Record<string, unknown>; return ({
        name: String(xr.name || ''),
        definition: String(xr.definition || ''),
        target: String(xr.target || ''),
        actionWhenBreached: String(xr.actionWhenBreached || xr.action_when_breached || ''),
      })})
    : []
  const mktg = ensureStringArray(r.marketingAttribution || r.marketing_attribution)
  return {
    operationalDashboard: ensureStringArray(r.operationalDashboard || r.operational_dashboard),
    capacityDashboard: ensureStringArray(r.capacityDashboard || r.capacity_dashboard),
    ...(mktg.length > 0 ? { marketingAttribution: mktg } : {}),
    kpis,
  }
}

function normalizeDemoPlan(raw: unknown): FSDDemoPlan | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const mapping: FSDEvaluationCriterion[] = Array.isArray(r.evaluationMapping || r.evaluation_mapping)
    ? ((r.evaluationMapping || r.evaluation_mapping) as unknown[]).filter((x: unknown) => x && typeof x === 'object').map((x: unknown) => { const xr = x as Record<string, unknown>; return ({
        criterion: String(xr.criterion || ''),
        evidence: String(xr.evidence || ''),
        whereToSee: String(xr.whereToSee || xr.where_to_see || ''),
      })})
    : []
  return {
    sampleData: ensureStringArray(r.sampleData || r.sample_data),
    walkthrough: ensureStringArray(r.walkthrough),
    evaluationMapping: mapping,
  }
}

function normalizeClosure(raw: unknown): FSDClosure | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  return {
    risks: ensureStringArray(r.risks),
    openQuestions: ensureStringArray(r.openQuestions || r.open_questions),
    nextSteps: ensureStringArray(r.nextSteps || r.next_steps),
  }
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

  let inString = false
  let escaped = false
  const stack: ('}' | ']')[] = []
  let validEnd = start

  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (escaped) { escaped = false; continue }
    if (ch === '\\' && inString) { escaped = true; continue }
    if (ch === '"') { inString = !inString; validEnd = i; continue }
    if (inString) continue

    if (ch === '{') { stack.push('}'); validEnd = i }
    else if (ch === '[') { stack.push(']'); validEnd = i }
    else if (ch === '}' || ch === ']') {
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop()
      } else if (stack.length > 0 && stack[stack.length - 1] !== ch) {
        stack.pop() // mismatched bracket, ignore and pop anyway
      }
      validEnd = i
      if (stack.length === 0) break
    } else if (ch !== ' ' && ch !== '\n' && ch !== '\r' && ch !== '\t' && ch !== ',') {
      validEnd = i
    }
  }

  let json = text.slice(start, validEnd + 1)

  // Remove any trailing unclosed key/values
  json = json.replace(/,\s*"[^"]*$/, '')
  json = json.replace(/,\s*$/, '')

  // Close remaining structures
  while (stack.length > 0) {
    json += stack.pop()
  }

  // Fix trailing commas before closing braces/brackets
  json = json.replace(/,\s*([}\]])/g, '$1')

  return json
}

export function cleanTranscriptForLLM(rawTranscript: string): string {
  const lines = rawTranscript.split('\n')
  const cleaned: string[] = []
  let lastSpeaker = ''
  let lastText = ''

  for (const line of lines) {
    const colonIdx = line.indexOf(':')
    let speaker = ''
    let text = ''

    if (colonIdx < 0) {
      if (!lastSpeaker) continue
      speaker = lastSpeaker
      text = line.trim()
    } else {
      speaker = line.slice(0, colonIdx).trim()
      text = line.slice(colonIdx + 1).trim()
    }

    if (!text) continue

    // Remove filler words
    text = text
      .replace(/\b(um|uh|erm|hmm|you know|like|basically|actually|literally|I mean|sort of|kind of)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim()

    // Remove stuttered repeated words (e.g., "the the the")
    text = text.replace(/\b(\w+)(?:\s+\1){1,}\b/gi, '$1')

    if (!text) continue

    // Merge consecutive same-speaker segments
    if (speaker === lastSpeaker) {
      lastText += (lastText ? ' ' : '') + text
    } else {
      if (lastSpeaker && lastText) cleaned.push(`${lastSpeaker}: ${lastText}`)
      lastSpeaker = speaker
      lastText = text
    }
  }
  if (lastSpeaker && lastText) cleaned.push(`${lastSpeaker}: ${lastText}`)

  // Deduplicate near-identical consecutive lines
  const deduped: string[] = []
  for (const line of cleaned) {
    if (deduped.length > 0 && deduped[deduped.length - 1] === line) continue
    deduped.push(line)
  }

  return deduped.join('\n')
}
