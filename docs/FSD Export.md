# FSD Generator — Claude Code Brief

**Goal:** Make our FSD generator produce documents structurally identical to the Law Partners reference FSD (the "Future Client Intake Platform / Decision-Grade Vendor Demo Specification"). The current pipeline (`baAi.ts` → `exportFSDToPDF` / `exportFSDToDOCX`) only covers a flat subset of that structure. We need to extend it.

There are **three workstreams** in this brief:

1. Extend the `FSDDocument` TypeScript schema in `baAi.ts`.
2. Extend the PDF + DOCX renderers to draw the new sections **using the existing visual system** (see §3 for typography, palette, and the repeating section pattern — do not introduce new fonts, sizes, or colors).
3. Update the AI generation prompt so the model fills the new schema correctly.

Keep all current sections working — this is **additive**, not a rewrite.

---

## 1. Reference Document Structure

The target FSD follows this top-level outline. Use this exact section order in the exported PDF/DOCX:

1. **Document Control** — title, client, prepared for, version, date, prepared by, status
2. **Document History** — date / version / description / prepared by
3. **Review & Approvals** — name / role / review focus / status-date
4. **Introduction** — Background, Objectives, Definition of Done
5. **Scope** — In Scope, Out of Scope
6. **Assumptions, Constraints, and Approach**
   - 6.1 Key Assumptions
   - 6.2 **Demo Classification Legend** (Configured / Integrated / Simulated / Talk-through) ← **new**
   - 6.3 Design Principles
7. **Stakeholders, Roles, and Permissions** — name / role / primary goals / key permissions / notes
8. **Solution Overview**
   - 8.1 Conceptual Architecture (capability / description / demo notes)
   - 8.2 **Entities (Data Objects)** ← **new** — bullet list of core domain entities with one-line descriptions
9. **End-to-End Workflow** ← **new whole section**
   - 9.1 Stage Model (stage / purpose / owner / entry triggers / exit criteria / SLA / next action examples)
   - 9.2 Allowed Transitions & Stage Skipping Prevention (prose list)
   - 9.3 Next Action Engine — action types + rule examples table (trigger / condition / next action / owner / due / rationale)
   - 9.4 Stagnation & SLA Monitoring (prose list)
10. **Required Scenarios** ← **new whole section** — each scenario has:
    - Objective (prose)
    - Actors (comma-separated)
    - Preconditions (optional bullet list)
    - Path Flow (numbered steps)
    - Governance & Controls (bullet list)
    - Demo Classification (capability / classification table)
11. **Functional Requirements Catalogue** — extend existing FR rows with `scenario` and `demoClassification` and `notes` columns
12. **Business Rules** (existing)
13. **Non-Functional Requirements** — split into Security & Privacy / Reliability / Performance like the sample
14. **Integration Requirements** — extend to inventory table (integration / purpose / data exchanged / demo approach / key notes)
15. **Data Model & Key Fields** ← **new** — grouped bullet lists per entity (Enquiry, Next Action, Interaction Timeline, Approval, Reporting Data)
16. **UX & Cognitive Load** ← **new**
    - Layout Principles (bullets)
    - Workbench Components (component / description / stage behaviour)
    - Accessibility & Operator Efficiency (bullets)
17. **Reporting, Dashboards & Operational Metrics** ← **new**
    - Operational Dashboard (bullets)
    - Capacity Dashboard (bullets)
    - Marketing & Attribution (bullets)
    - KPI Definitions (kpi / definition / target / action when breached)
18. **Demo Plan** ← **new**
    - Sample Data Set (bullets)
    - Walkthrough Narrative (numbered steps)
    - Evaluation Mapping (criterion / how demo evidences it / where to see it)
19. **Risks, Open Questions, Next Steps** ← **new** — three subsections, each a bullet list
20. **Open Items** (existing)
21. **Sign-off** (existing)

---

## 2. Schema Changes (`baAi.ts`)

Add these types and extend `FSDDocument`. Keep all existing fields — only add.

```ts
// Demo realism vocabulary used throughout
export type DemoClassification =
  | 'Configured'
  | 'Integrated'
  | 'Simulated'
  | 'Talk-through'
  | string // allow combinations like "Integrated / Simulated"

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
  nextAction: string        // include "(Required|Advisory|Escalated)" inline
  owner: string
  due: string
  rationale: string
}

export interface FSDWorkflow {
  stages: FSDStage[]
  allowedTransitions: string[]          // bullet list of prose rules
  nextActionTypes: string[]             // Required / Advisory / Escalated definitions
  nextActionRules: FSDNextActionRule[]
  stagnationRules: string[]             // bullet list
}

export interface FSDScenarioDemoRow {
  capability: string
  classification: DemoClassification
}

export interface FSDScenario {
  id: string                            // "S1", "S2", ...
  title: string
  objective: string
  actors: string                        // comma-separated
  preconditions?: string[]
  pathFlow: string[]                    // ordered steps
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
  entity: string                        // "Enquiry", "Next Action / Task", ...
  fields: string[]                      // bullet list of grouped fields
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
  criterion: string                     // include weight, e.g. "Intake workflow realism (30%)"
  evidence: string
  whereToSee: string
}

export interface FSDDemoPlan {
  sampleData: string[]
  walkthrough: string[]                 // numbered narrative steps
  evaluationMapping: FSDEvaluationCriterion[]
}

export interface FSDClosure {
  risks: string[]
  openQuestions: string[]
  nextSteps: string[]
}

// Extend the existing requirement to match the catalogue table
export interface FSDRequirement {
  id: string
  description: string
  priority: 'Must' | 'Should' | 'Could' | 'Won\u2019t' | string
  acceptanceCriteria: string[]
  scenario?: string                     // "S1", "S4/S7"
  demoClassification?: DemoClassification
  notes?: string
}

// Add to FSDDocument (keep existing fields):
export interface FSDDocument {
  // ... existing fields ...
  demoClassificationLegend?: FSDDemoLegendEntry[]
  entities?: FSDEntity[]
  workflow?: FSDWorkflow
  scenarios?: FSDScenario[]
  integrationInventory?: FSDIntegration[]   // richer than the existing integrationRequirements
  dataModel?: FSDDataModelGroup[]
  ux?: FSDUx
  reporting?: FSDReporting
  demoPlan?: FSDDemoPlan
  closure?: FSDClosure
}
```

All new fields are optional so existing FSDs continue to render.

---

## 3. Visual System & Typography

This is the existing pattern. Every new section in §4 must reuse it exactly — no new fonts, sizes, or colors. The constants are already defined at the top of the export script; reuse them, do not redeclare.

### Page setup

| | PDF | DOCX |
|---|---|---|
| Page size | A4 (`'a4'`, mm units) | A4 (docx default) |
| Margins | 15mm all sides (`PDF_MARGIN`) | 851 twips sides + top (~1.5cm); bottom = 851 + 283 (extra footer space) |
| Content width | 180mm (`PDF_INNER_W`) | full page minus margins |

### Color palette (use these exact values — do not introduce new colors)

| Token | PDF (RGB) | DOCX (Hex) | Used for |
|---|---|---|---|
| Brand blue | `31, 78, 121` (`PDF_BLUE`) | `1F4E79` (`DOCX_BLUE`) | Section header bars |
| Label background | `232, 238, 247` (`PDF_LABEL_BG`) | `E8EEF7` (`DOCX_LABEL_BG`) | Left-column label cells, table header cells |
| Alt row | `242, 242, 242` (`PDF_ALT_ROW`) | `F2F2F2` (`DOCX_ALT_BG`) | Every other body row |
| Border | `180, 188, 204` (`PDF_BORDER`) | `B4BCCC` (`DOCX_BORDER`) | All table borders (0.25mm PDF, size 4 DOCX) |
| Body text | `17, 17, 17` (`PDF_TEXT`) | `111111` | All body content |
| Label text (DOCX only) | — | `1F2937` | Bold label cell text (PDF reuses `PDF_TEXT`) |
| Muted | `110, 110, 110` (`PDF_GREY_TEXT`) | `888888` | Footer page numbers |
| White | `255, 255, 255` | `FFFFFF` | Header bar text, default row background |

### Font sizes

**PDF (jsPDF, points).** Font family is `helvetica` everywhere.

| Token | Size | Weight | Where used |
|---|---|---|---|
| `PDF_HEADER_SIZE` | **10.5pt** | bold | Section header bar text (white on blue) |
| `PDF_BODY_SIZE` | **9pt** | normal | All table body cells |
| `PDF_BODY_SIZE` | **9pt** | bold | Label column in label/value tables; header row in N-column tables |
| `PDF_SMALL_SIZE` | **7.5pt** | normal | Footer "Page X of Y" |

**DOCX (docx-js, half-points — size 22 = 11pt).** Font family defaults to client default (Calibri/Aptos depending on Word version); do not override.

| Token | Half-pt | Real pt | Weight | Where used |
|---|---|---|---|---|
| Header bar text | **22** | 11pt | bold, white | Section header bar (`docxSectionHeader`) |
| Label cell text | **18** | 9pt | bold, color `1F2937` | Left column of `docxDataRow` |
| Value cell text | **18** | 9pt | normal, color `111111` | Right column of `docxDataRow`, full-width rows |
| Footer text | **14** | 7pt | normal, color `888888` | Page number footer |

All new helpers must pass `size: 18` for body and `size: 22` only inside section headers. Do not invent intermediate sizes.

### The repeating section pattern

Every section — current and new — follows this recipe. Read it once; everything in §4 is a variation.

1. **Section header bar** — full-width blue bar (`PDF_BLUE` / `DOCX_BLUE`), 9mm tall in PDF / 300 twips minimum in DOCX, centered white bold title at the header size. In PDF, the bar reserves ≥20mm of remaining page space; if less, `addPage()` first.
2. **Section body** — one of three layouts (all share the same border color, padding, and 9pt body text):
   - **Label/value table** (2-col, 28% / 72% in DOCX; 50mm / 130mm in PDF). Left = light-blue background + bold label. Right = alternating white/grey rows. → Document Control, Functional/Business/NFR/Integration Requirements, Demo Classification Legend, scenario sub-blocks (Actors, Preconditions, Path Flow, Governance).
   - **Full-width row** (1-col, spans both columns). No alternating. Used for prose blocks. Bullets prefixed with `• `; numbered lists prefixed with `1. `, `2. `, ... → Background, Objectives, Definition of Done, Allowed Transitions, Stagnation Rules, Risks, Open Questions, Next Steps, scenario Objective.
   - **N-column table** (3 to 7 columns). First row is a header row with `PDF_LABEL_BG` / `E8EEF7` background and bold text. Body rows alternate white/grey. → Document History, Review & Approvals, Stage Model, Next Action Rules, Stakeholders, Solution Architecture, KPIs, Evaluation Mapping, Integration Inventory, Workbench Components, Scenario Demo Classification.
3. **No gap between header bar and body.** They sit flush. `(doc as any).lastAutoTable.finalY` is the next section's starting Y in PDF; in DOCX they're sibling rows of the same outer table.
4. **No gap between successive sub-blocks within a scenario.** A scenario is one visual unit under one header bar.

### Cell padding (do not deviate)

| | PDF (mm) | DOCX (twips) |
|---|---|---|
| Top / Bottom | 2.5 | 60 |
| Left / Right | 3.5 (5 for full-width rows) | 80 |

### Borders (do not deviate)

- PDF: line color `PDF_BORDER`, width `0.25` (mm). Apply to all four outer sides + inside H and V on every table.
- DOCX: `BorderStyle.SINGLE`, size `4`, color `B4BCCC`, applied to `top`, `bottom`, `left`, `right`, `insideH`, `insideV` (the existing `TABLE_BORDERS` constant).

### Scenario sub-block pattern

Each scenario in §10 of the document emits **one section bar** titled `Scenario {id}: {title}`, then these sub-blocks stacked flush, in this order:

| Sub-block | Layout | DOCX label | PDF rendering |
|---|---|---|---|
| Objective | Full-width row | (none) | `pdfFullRow` |
| Actors | Label/value, 1 row | `Actors` | row in `pdfLabelValueTable` |
| Preconditions | Label/value, value is `• ` bulleted | `Preconditions` | row in `pdfLabelValueTable` |
| Path Flow | Label/value, value is `1. `, `2. `, ... numbered | `Path Flow` | row in `pdfLabelValueTable` |
| Governance & Controls | Label/value, value is `• ` bulleted | `Governance` | row in `pdfLabelValueTable` |
| Demo Classification | 2-column N-column table (Capability / Classification) with header row | (table header) | `pdfNColumnTable` (head=2, body rows alternate) |

Do not emit additional section bars between sub-blocks — the scenario reads as one unit.

### Footer pattern

Both formats: centered, muted grey, "Page X of Y". PDF at y=291 (mm), small size. DOCX uses `PageNumber.CURRENT` / `PageNumber.TOTAL_PAGES` at half-pt size 14. Already implemented; do not modify.

### What NOT to do

- **No new fonts.** Helvetica in PDF, default in DOCX. Don't add `font: 'Arial'` or anything else to TextRuns.
- **No new colors.** Only the palette above.
- **No font sizes other than the four PDF sizes (`7.5 / 9 / 9 bold / 10.5 bold`) and three DOCX sizes (`14 / 18 / 22`)** listed above.
- **No spacing tweaks** — `spacing: { before: 0, after: 0 }` everywhere in DOCX. PDF cell padding is fixed.
- **No header row in label/value tables.** Only N-column tables have header rows.
- **No bold body text.** Bold is reserved for: (a) labels in label/value tables, (b) header row cells in N-column tables, (c) section bar titles.
- **No icons, emoji, or unicode bullets other than `•` for bullet lists and `N.` for numbered lists** (the existing convention).
- **No tables-as-dividers** in DOCX — empty cells render as visible boxes.

---

## 4. Renderer Changes (PDF + DOCX export script)

Same visual language as §3 — blue section bars, light-blue label cells, alternating row shading, page footer, all reusing the existing color/size constants. Just add new section blocks. Skip every new section if its data is missing.

### New helper reuse map

| New section | PDF helper | DOCX helper |
|---|---|---|
| Demo Classification Legend | `pdfLabelValueTable` (label = term, value = description) | `docxDataRow` per entry |
| Entities | `pdfFullRow` (bulleted) | `docxFullWidthRow` |
| Stage Model | new `pdfMultiColumnTable` with 7 columns | new `docxStageRow` (label = stage name, value = multi-line "Purpose / Owner / Triggers / Exit / SLA / Next Actions") |
| Allowed Transitions / Stagnation / Action Types | `pdfFullRow` (bulleted) | `docxFullWidthRow` |
| Next Action Rules | new `pdfSixColumnTable` | `docxDataRow` (label = trigger, value = multi-line) |
| Scenarios | per scenario: section bar with scenario id+title, then 5 sub-blocks (Objective full row, Actors+Preconditions label/value, Path Flow bulleted, Governance bulleted, Demo Classification 2-col table) | mirror with `docxSectionHeader` + `docxDataRow` rows |
| Integration Inventory | `pdfFiveColumnTable` | `docxDataRow` per integration |
| Data Model | one section bar; per entity a `docxDataRow` (label = entity name, value = bulleted fields). PDF equivalent: label/value table | as above |
| Workbench Components | `pdfThreeColumnTable` | `docxDataRow` per component |
| KPI Definitions | `pdfFourColumnTable` | `docxDataRow` per KPI |
| Evaluation Mapping | `pdfThreeColumnTable` | `docxDataRow` per criterion |
| Risks / Open Qs / Next Steps | three `pdfFullRow` calls under one section bar (or three section bars) | three `docxFullWidthRow` rows under headers |

### Generalising the multi-column helpers

The existing `pdfThreeColumnTable` / `pdfFourColumnTable` duplicate logic. Replace them with one generic:

```ts
function pdfNColumnTable(
  doc: jsPDF,
  head: string[],
  rows: string[][],
  y: number,
  opts: { firstColAsLabel?: boolean } = {},
) { /* ... */ }
```

Same alternating-row + label-bg behaviour, but column count comes from `head.length`. Keep the existing 3-col and 4-col functions as thin wrappers so the rest of the file is untouched.

### Section ordering

Match the reference outline in §1 exactly. New sections slot into the existing PDF/DOCX flow in this order:

```
Document Control
Document History
Review & Approvals
Background
Objectives
Definition of Done
Scope (In/Out)
Key Assumptions
Demo Classification Legend          ← NEW
Design Principles
Stakeholders & Roles
Solution Architecture
Entities                            ← NEW
Stage Model                         ← NEW
Allowed Transitions                 ← NEW
Next Action Engine (types + rules)  ← NEW
Stagnation & SLA Monitoring         ← NEW
Required Scenarios (S1..Sn)         ← NEW (each as its own section bar)
Functional Requirements
Business Rules
Non-Functional Requirements
Integration Requirements (legacy)
Integration Inventory               ← NEW
Data Model                          ← NEW
UX & Cognitive Load                 ← NEW
Reporting (incl. KPIs)              ← NEW
Demo Plan                           ← NEW
Risks / Open Questions / Next Steps ← NEW
Open Items
Sign-off
```

### Requirement row update

`reqRow()` (PDF) and `docxReqValue()` (DOCX) currently emit description + AC + priority. Extend both to append, when present:

```
Scenario: S4/S7
Demo: Integrated / Simulated
Notes: ...
```

Each on its own line. Don't break the existing layout when those fields are absent.

---

## 5. AI Generation Prompt

This is the prompt the model receives to produce the JSON that feeds the exporter. Keep it as a constant in the AI module (e.g. `FSD_GENERATION_PROMPT` in `baAi.ts`). Replace the current prompt entirely.

### System prompt

```
You are a senior business analyst producing a Functional Specification Document (FSD)
for a vendor demo or prototype. You write decision-grade specifications: precise, governed,
and focused on what will actually be demonstrated — not generic CRM features.

Output a SINGLE valid JSON object that matches the FSDDocument TypeScript schema provided
in the user message. No prose, no markdown, no code fences — JSON only.

Style rules:
- Be specific. "Configured: stage layouts, key fields, activity timeline." beats "CRM workflow."
- Every capability/scenario/requirement must carry a demoClassification value from:
  "Configured", "Integrated", "Simulated", "Talk-through", or a combination like
  "Integrated / Simulated".
- Functional requirements use priority MoSCoW values: Must / Should / Could / Won't.
- Stages must enforce governance: state entry triggers AND exit criteria explicitly.
- Next Action rules must be explainable — each rule has a user-facing rationale.
- Scenarios must include: Objective, Actors, Preconditions (when relevant), Path Flow
  as numbered steps, Governance & Controls, and a per-capability demo classification table.
- KPIs must include a target/threshold AND the action taken when breached.
- Don't invent vendor names unless the user supplies them. Use placeholders like
  "(target matter management system)" if needed.
- Don't promise features that depend on a vendor roadmap. Everything described must
  be deliverable using current platform capabilities.

If the user's input is thin, fill gaps with realistic, conservative defaults consistent
with the domain implied by their brief. Mark anything genuinely unknown in
closure.openQuestions.
```

### User-message template

```
Generate an FSD for the following engagement.

Context / brief:
{{USER_BRIEF}}

Document metadata:
- Title: {{TITLE}}
- Client: {{CLIENT}}
- Prepared for: {{PREPARED_FOR}}
- Version: {{VERSION}}
- Date: {{DATE}}
- Prepared by: {{PREPARED_BY}}
- Status: {{STATUS}}

Produce a JSON object conforming to this schema (TypeScript):

{{PASTE THE FSDDocument INTERFACE + ALL CHILD INTERFACES FROM §2 HERE}}

Required content rules:
1. docInfo, background, objectives (>= 3), definitionOfDone (>= 3), scope (in + out)
   must be populated.
2. demoClassificationLegend must list all four terms with one-line definitions.
3. stakeholders: at least 3 distinct roles with name, role, primaryGoals,
   keyPermissions, notes.
4. solutionArchitecture: capability-layer table (>= 5 rows).
5. entities: >= 5 core domain objects.
6. workflow.stages: >= 4 stages with all 7 columns populated.
7. workflow.nextActionRules: >= 5 representative rules.
8. scenarios: >= 6 scenarios covering the full lifecycle implied by the brief.
   Each scenario.id is "S{n}". Each must have a demoClassification table.
9. functionalRequirements: >= 15 FRs. Each FR must reference at least one
   scenario id ("S1", "S2/S4", etc.) and a demoClassification.
10. integrationInventory: >= 3 integrations with all 5 columns populated.
11. dataModel: one group per entity in §5, each with grouped field bullets.
12. ux.workbenchComponents: >= 5 components.
13. reporting.kpis: >= 4 KPIs with target + action-when-breached.
14. demoPlan.walkthrough: numbered narrative that calls scenarios by id.
15. demoPlan.evaluationMapping: rows must sum to 100% across criterion weights.
16. closure: risks (>= 3), openQuestions (>= 3), nextSteps (>= 3).

Output JSON only.
```

### Few-shot anchor (optional, costs tokens but improves output)

Include one full scenario from the Law Partners reference as a few-shot example so the model locks onto the right level of specificity. Example:

```json
{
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
    "EL receives call in CRM (and optionally on mobile), reviews enquiry context, and continues conversation without leaving the CRM.",
    "Recording and transcript are accessible from the enquiry timeline; system generates call summary (if available) and proposes next actions."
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
}
```

---

## 6. Acceptance Checklist

- [ ] `FSDDocument` extended with all interfaces in §2; existing fields untouched.
- [ ] PDF export renders every new section in the §3 order, skipping absent ones.
- [ ] DOCX export renders every new section in the same order.
- [ ] Each scenario emits its own section bar with the 5 sub-blocks.
- [ ] Functional Requirements table shows scenario + demo classification columns when present.
- [ ] `pdfNColumnTable` replaces the 3/4-column duplicates (with backwards-compatible wrappers).
- [ ] Demo legend, KPI table, evaluation mapping, integration inventory, workbench components all render with alternating row shading.
- [ ] AI prompt updated; regenerating an FSD from a one-paragraph brief produces output structurally comparable to the Law Partners reference (verify by exporting both PDF and DOCX).
- [ ] Filename helper `fsdFileName` unchanged; footer/page-number behaviour unchanged.

---

## 7. Out of Scope (don't touch)

- Tauri save flow / browser fallback in `saveBinary`.
- Color palette constants — reuse exactly as documented in §3.
- Font sizes (`PDF_HEADER_SIZE`, `PDF_BODY_SIZE`, `PDF_SMALL_SIZE`, and the DOCX half-pt values 14/18/22) — reuse exactly.
- Page margins (15mm PDF, 851 twips DOCX).
- The `arrayBufferToBase64` helper.
- The page-number footer logic (`addPdfFooters`, `docxFooter`).