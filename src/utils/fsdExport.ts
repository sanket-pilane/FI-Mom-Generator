import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeightRule,
  PageNumber,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx'
import { type FSDDocument, type FSDRequirement } from './baAi'


// ── PDF constants ────────────────────────────────────────────────────────────
const PDF_MARGIN = 15
const PDF_INNER_W = 180
const PDF_LABEL_W = 50
const PDF_VALUE_W = PDF_INNER_W - PDF_LABEL_W
const PDF_BLUE: [number, number, number] = [31, 78, 121]
const PDF_LABEL_BG: [number, number, number] = [232, 238, 247]
const PDF_ALT_ROW: [number, number, number] = [242, 242, 242]
const PDF_BORDER: [number, number, number] = [180, 188, 204]
const PDF_TEXT: [number, number, number] = [17, 17, 17]
const PDF_GREY_TEXT: [number, number, number] = [110, 110, 110]
const PDF_BODY_SIZE = 9
const PDF_SMALL_SIZE = 7.5
const PDF_HEADER_SIZE = 10.5

// ── DOCX constants ───────────────────────────────────────────────────────────
const DOCX_BLUE = '1F4E79'
const DOCX_LABEL_BG = 'E8EEF7'
const DOCX_ALT_BG = 'F2F2F2'
const DOCX_BORDER = { style: BorderStyle.SINGLE, size: 4, color: 'B4BCCC' }
const TABLE_BORDERS = {
  top: DOCX_BORDER, bottom: DOCX_BORDER, left: DOCX_BORDER,
  right: DOCX_BORDER, insideH: DOCX_BORDER, insideV: DOCX_BORDER,
}
const CELL_MARGINS = { top: 60, bottom: 60, left: 80, right: 80 }
const PAGE_MARGIN_TWIPS = 851

// ── Filename helpers ──────────────────────────────────────────────────────────

function fsdFileName(fsd: FSDDocument, ext: 'pdf' | 'docx'): string {
  const slug = fsd.docInfo.title
    .replace(/[^a-zA-Z0-9]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 40)
  return `FSD_${slug}_${fsd.docInfo.version}.${ext}`
}

// ── PDF export ────────────────────────────────────────────────────────────────

export async function exportFSDToPDF(fsd: FSDDocument): Promise<string | undefined> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  let y = PDF_MARGIN

  // ── Document Control ─────────────────────────────────────────────────────
  y = pdfSectionBar(doc, 'Document Control', y)
  pdfLabelValueTable(doc, [
    ['Title', fsd.docInfo.title || '–'],
    ...(fsd.docInfo.client ? [['Client', fsd.docInfo.client] as [string, string]] : []),
    ...(fsd.docInfo.preparedFor ? [['Prepared For', fsd.docInfo.preparedFor] as [string, string]] : []),
    ['Version', fsd.docInfo.version || '–'],
    ['Date', fsd.docInfo.date || '–'],
    ['Prepared By', fsd.docInfo.preparedBy || '–'],
    ['Status', fsd.docInfo.status || '–'],
  ], y)

  if (fsd.documentHistory.length) {
    y = pdfSectionBar(doc, 'Document History', pdfY(doc))
    pdfFourColumnTable(doc, ['Date', 'Version', 'Description', 'Prepared By'],
      fsd.documentHistory.map(h => [h.date, h.version, h.description, h.preparedBy]), y)
  }

  if (fsd.reviewApprovals.length) {
    y = pdfSectionBar(doc, 'Review & Approvals', pdfY(doc))
    pdfFourColumnTable(doc, ['Name', 'Role', 'Review Focus', 'Status / Date'],
      fsd.reviewApprovals.map(r => [r.name, r.role, r.reviewFocus, r.statusDate || '–']), y)
  }

  // ── Introduction ─────────────────────────────────────────────────────────
  if (fsd.background) {
    y = pdfSectionBar(doc, 'Background', pdfY(doc))
    pdfFullRow(doc, fsd.background, y)
  }

  if (fsd.objectives.length) {
    y = pdfSectionBar(doc, 'Objectives', pdfY(doc))
    pdfFullRow(doc, fsd.objectives.map((o, i) => `${i + 1}. ${o}`).join('\n'), y)
  }

  if (fsd.definitionOfDone.length) {
    y = pdfSectionBar(doc, 'Definition of Done', pdfY(doc))
    pdfFullRow(doc, fsd.definitionOfDone.map((d, i) => `${i + 1}. ${d}`).join('\n'), y)
  }

  // ── Scope ────────────────────────────────────────────────────────────────
  if (fsd.scope.inScope.length) {
    y = pdfSectionBar(doc, 'Scope — In Scope', pdfY(doc))
    pdfFullRow(doc, '• ' + fsd.scope.inScope.join('\n• '), y)
  }

  if (fsd.scope.outOfScope.length) {
    y = pdfSectionBar(doc, 'Scope — Out of Scope', pdfY(doc))
    pdfFullRow(doc, '• ' + fsd.scope.outOfScope.join('\n• '), y)
  }

  // ── Assumptions ──────────────────────────────────────────────────────────
  if (fsd.assumptions.length) {
    y = pdfSectionBar(doc, 'Key Assumptions', pdfY(doc))
    pdfFullRow(doc, fsd.assumptions.map((a, i) => `${i + 1}. ${a}`).join('\n'), y)
  }

  // ── Demo Classification Legend ────────────────────────────────────────────
  if (fsd.demoClassificationLegend?.length) {
    y = pdfSectionBar(doc, 'Demo Classification Legend', pdfY(doc))
    pdfLabelValueTable(doc, fsd.demoClassificationLegend.map(e => [e.label, e.description] as [string, string]), y)
  }

  // ── Design Principles ─────────────────────────────────────────────────────
  if (fsd.designPrinciples.length) {
    y = pdfSectionBar(doc, 'Design Principles', pdfY(doc))
    pdfFullRow(doc, fsd.designPrinciples.map((p, i) => `${i + 1}. ${p}`).join('\n'), y)
  }

  // ── Stakeholders ─────────────────────────────────────────────────────────
  if (fsd.stakeholders.length) {
    y = pdfSectionBar(doc, 'Stakeholders & Roles', pdfY(doc))
    pdfFourColumnTable(doc, ['Name / Role', 'Primary Goals', 'Key Permissions', 'Notes'],
      fsd.stakeholders.map(s => [
        s.role ? `${s.name}\n(${s.role})` : s.name,
        s.primaryGoals || '–',
        s.keyPermissions || '–',
        s.notes || '–',
      ]), y)
  }

  // ── Solution Architecture ─────────────────────────────────────────────────
  if (fsd.solutionArchitecture.length) {
    y = pdfSectionBar(doc, 'Solution Architecture', pdfY(doc))
    pdfThreeColumnTable(doc, ['Capability', 'Description', 'Demo Notes'],
      fsd.solutionArchitecture.map(a => [a.capability, a.description, a.demoNotes]), y)
  }

  // ── Entities ─────────────────────────────────────────────────────────────
  if (fsd.entities?.length) {
    y = pdfSectionBar(doc, 'Entities (Data Objects)', pdfY(doc))
    pdfFullRow(doc, fsd.entities.map(e => `• ${e.name}: ${e.description}`).join('\n'), y)
  }

  // ── Workflow ─────────────────────────────────────────────────────────────
  if (fsd.workflow) {
    const wf = fsd.workflow
    if (wf.stages.length) {
      y = pdfSectionBar(doc, 'End-to-End Workflow — Stage Model', pdfY(doc))
      pdfNColumnTable(doc,
        ['Stage', 'Purpose', 'Owner', 'Entry Triggers', 'Exit Criteria', 'SLA', 'Next Action Examples'],
        wf.stages.map(s => [s.name, s.purpose, s.typicalOwner, s.entryTriggers, s.exitCriteria, s.defaultSla, s.nextActionExamples]),
        pdfY(doc))
    }
    if (wf.allowedTransitions.length) {
      y = pdfSectionBar(doc, 'Allowed Transitions & Stage Skipping Prevention', pdfY(doc))
      pdfFullRow(doc, wf.allowedTransitions.map(t => `• ${t}`).join('\n'), pdfY(doc))
    }
    if (wf.nextActionTypes.length || wf.nextActionRules.length) {
      y = pdfSectionBar(doc, 'Next Action Engine', pdfY(doc))
      if (wf.nextActionTypes.length) pdfFullRow(doc, wf.nextActionTypes.map(t => `• ${t}`).join('\n'), pdfY(doc))
      if (wf.nextActionRules.length) {
        pdfNColumnTable(doc,
          ['Trigger', 'Condition', 'Next Action', 'Owner', 'Due', 'Rationale'],
          wf.nextActionRules.map(r => [r.trigger, r.condition, r.nextAction, r.owner, r.due, r.rationale]),
          pdfY(doc))
      }
    }
    if (wf.stagnationRules.length) {
      y = pdfSectionBar(doc, 'Stagnation & SLA Monitoring', pdfY(doc))
      pdfFullRow(doc, wf.stagnationRules.map(r => `• ${r}`).join('\n'), pdfY(doc))
    }
  }

  // ── Scenarios ─────────────────────────────────────────────────────────────
  if (fsd.scenarios?.length) {
    for (const sc of fsd.scenarios) {
      y = pdfSectionBar(doc, `Scenario ${sc.id}: ${sc.title}`, pdfY(doc))
      pdfFullRow(doc, sc.objective, pdfY(doc))
      const lvRows: [string, string][] = [
        ['Actors', sc.actors],
      ]
      if (sc.preconditions?.length) lvRows.push(['Preconditions', '• ' + sc.preconditions.join('\n• ')])
      lvRows.push(['Path Flow', sc.pathFlow.map((s, i) => `${i + 1}. ${s}`).join('\n')])
      if (sc.governanceControls.length) lvRows.push(['Governance', '• ' + sc.governanceControls.join('\n• ')])
      pdfLabelValueTable(doc, lvRows, pdfY(doc))
      if (sc.demoClassification.length) {
        pdfNColumnTable(doc,
          ['Capability', 'Classification'],
          sc.demoClassification.map(d => [d.capability, d.classification]),
          pdfY(doc))
      }
    }
  }

  // ── Functional Requirements ──────────────────────────────────────────────
  if (fsd.functionalRequirements.length) {
    y = pdfSectionBar(doc, 'Functional Requirements', pdfY(doc))
    pdfLabelValueTable(doc, fsd.functionalRequirements.map(reqRow), y)
  }

  // ── Business Rules ───────────────────────────────────────────────────────
  if (fsd.businessRules.length) {
    y = pdfSectionBar(doc, 'Business Rules', pdfY(doc))
    pdfLabelValueTable(doc, fsd.businessRules.map(reqRow), y)
  }

  // ── Non-Functional Requirements ──────────────────────────────────────────
  if (fsd.nonFunctionalRequirements.length) {
    y = pdfSectionBar(doc, 'Non-Functional Requirements', pdfY(doc))
    pdfLabelValueTable(doc, fsd.nonFunctionalRequirements.map(reqRow), y)
  }

  // ── Integration Requirements ─────────────────────────────────────────────
  if (fsd.integrationRequirements.length) {
    y = pdfSectionBar(doc, 'Integration Requirements', pdfY(doc))
    pdfLabelValueTable(doc, fsd.integrationRequirements.map(reqRow), y)
  }

  // ── Integration Inventory ─────────────────────────────────────────────────
  if (fsd.integrationInventory?.length) {
    y = pdfSectionBar(doc, 'Integration Inventory', pdfY(doc))
    pdfNColumnTable(doc,
      ['Integration', 'Purpose', 'Data Exchanged', 'Demo Approach', 'Key Notes'],
      fsd.integrationInventory.map(i => [i.name, i.purpose, i.dataExchanged, i.demoApproach, i.keyNotes]),
      pdfY(doc))
  }

  // ── Data Model ────────────────────────────────────────────────────────────
  if (fsd.dataModel?.length) {
    y = pdfSectionBar(doc, 'Data Model & Key Fields', pdfY(doc))
    pdfLabelValueTable(doc, fsd.dataModel.map(g => [g.entity, g.fields.map(f => `• ${f}`).join('\n')] as [string, string]), y)
  }

  // ── UX & Cognitive Load ───────────────────────────────────────────────────
  if (fsd.ux) {
    y = pdfSectionBar(doc, 'UX & Cognitive Load', pdfY(doc))
    if (fsd.ux.layoutPrinciples.length) pdfFullRow(doc, fsd.ux.layoutPrinciples.map(p => `• ${p}`).join('\n'), pdfY(doc))
    if (fsd.ux.workbenchComponents.length) {
      pdfNColumnTable(doc,
        ['Component', 'Description', 'Stage Behaviour'],
        fsd.ux.workbenchComponents.map(c => [c.component, c.description, c.stageBehaviour]),
        pdfY(doc))
    }
    if (fsd.ux.accessibilityNotes.length) pdfFullRow(doc, fsd.ux.accessibilityNotes.map(n => `• ${n}`).join('\n'), pdfY(doc))
  }

  // ── Reporting & KPIs ─────────────────────────────────────────────────────
  if (fsd.reporting) {
    y = pdfSectionBar(doc, 'Reporting, Dashboards & Operational Metrics', pdfY(doc))
    if (fsd.reporting.operationalDashboard.length) pdfFullRow(doc, fsd.reporting.operationalDashboard.map(b => `• ${b}`).join('\n'), pdfY(doc))
    if (fsd.reporting.capacityDashboard.length) pdfFullRow(doc, fsd.reporting.capacityDashboard.map(b => `• ${b}`).join('\n'), pdfY(doc))
    if (fsd.reporting.marketingAttribution?.length) pdfFullRow(doc, fsd.reporting.marketingAttribution.map(b => `• ${b}`).join('\n'), pdfY(doc))
    if (fsd.reporting.kpis.length) {
      pdfNColumnTable(doc,
        ['KPI', 'Definition', 'Target', 'Action When Breached'],
        fsd.reporting.kpis.map(k => [k.name, k.definition, k.target, k.actionWhenBreached]),
        pdfY(doc))
    }
  }

  // ── Demo Plan ─────────────────────────────────────────────────────────────
  if (fsd.demoPlan) {
    y = pdfSectionBar(doc, 'Demo Plan', pdfY(doc))
    if (fsd.demoPlan.sampleData.length) pdfFullRow(doc, fsd.demoPlan.sampleData.map(d => `• ${d}`).join('\n'), pdfY(doc))
    if (fsd.demoPlan.walkthrough.length) pdfFullRow(doc, fsd.demoPlan.walkthrough.map((s, i) => `${i + 1}. ${s}`).join('\n'), pdfY(doc))
    if (fsd.demoPlan.evaluationMapping.length) {
      pdfNColumnTable(doc,
        ['Criterion', 'How Demo Evidences It', 'Where to See'],
        fsd.demoPlan.evaluationMapping.map(e => [e.criterion, e.evidence, e.whereToSee]),
        pdfY(doc))
    }
  }

  // ── Risks / Open Questions / Next Steps ───────────────────────────────────
  if (fsd.closure) {
    y = pdfSectionBar(doc, 'Risks, Open Questions & Next Steps', pdfY(doc))
    if (fsd.closure.risks.length) pdfFullRow(doc, 'Risks:\n' + fsd.closure.risks.map(r => `• ${r}`).join('\n'), pdfY(doc))
    if (fsd.closure.openQuestions.length) pdfFullRow(doc, 'Open Questions:\n' + fsd.closure.openQuestions.map(q => `• ${q}`).join('\n'), pdfY(doc))
    if (fsd.closure.nextSteps.length) pdfFullRow(doc, 'Next Steps:\n' + fsd.closure.nextSteps.map(s => `• ${s}`).join('\n'), pdfY(doc))
  }

  // ── Open Items ───────────────────────────────────────────────────────────
  if (fsd.openItems.length) {
    y = pdfSectionBar(doc, 'Open Items', pdfY(doc))
    pdfFourColumnTable(doc, ['ID', 'Item', 'Raised By', 'Priority'],
      fsd.openItems.map(o => [o.id, o.item, o.raisedBy, o.priority]), y)
  }

  // ── Sign-off ─────────────────────────────────────────────────────────────
  if (fsd.signOff.length) {
    y = pdfSectionBar(doc, 'Sign-off', pdfY(doc))
    pdfFourColumnTable(doc, ['Name', 'Role', 'Date', 'Signature'],
      fsd.signOff.map(s => [s.name, s.role, '', '']), y)
  }

  addPdfFooters(doc)
  return saveBinary(fsdFileName(fsd, 'pdf'), doc.output('arraybuffer'), 'application/pdf')
}

// ── DOCX export ───────────────────────────────────────────────────────────────

export async function exportFSDToDOCX(fsd: FSDDocument): Promise<string | undefined> {
  const rows: TableRow[] = []
  let alt = false

  // ── Document Control ─────────────────────────────────────────────────────
  rows.push(docxSectionHeader('Document Control'))
  alt = false
  rows.push(docxDataRow('Title', fsd.docInfo.title || '–', alt)); alt = !alt
  if (fsd.docInfo.client) { rows.push(docxDataRow('Client', fsd.docInfo.client, alt)); alt = !alt }
  if (fsd.docInfo.preparedFor) { rows.push(docxDataRow('Prepared For', fsd.docInfo.preparedFor, alt)); alt = !alt }
  rows.push(docxDataRow('Version', fsd.docInfo.version || '–', alt)); alt = !alt
  rows.push(docxDataRow('Date', fsd.docInfo.date || '–', alt)); alt = !alt
  rows.push(docxDataRow('Prepared By', fsd.docInfo.preparedBy || '–', alt)); alt = !alt
  rows.push(docxDataRow('Status', fsd.docInfo.status || '–', alt))

  if (fsd.documentHistory.length) {
    rows.push(docxSectionHeader('Document History'))
    alt = false
    for (const h of fsd.documentHistory) {
      rows.push(docxDataRow(`${h.date}  v${h.version}`, `${h.description} — ${h.preparedBy}`, alt))
      alt = !alt
    }
  }

  if (fsd.reviewApprovals.length) {
    rows.push(docxSectionHeader('Review & Approvals'))
    alt = false
    for (const r of fsd.reviewApprovals) {
      rows.push(docxDataRow(`${r.name} (${r.role})`, `${r.reviewFocus}${r.statusDate ? ' — ' + r.statusDate : ''}`, alt))
      alt = !alt
    }
  }

  // ── Introduction ─────────────────────────────────────────────────────────
  if (fsd.background) {
    rows.push(docxSectionHeader('Background'))
    rows.push(docxFullWidthRow(fsd.background))
  }

  if (fsd.objectives.length) {
    rows.push(docxSectionHeader('Objectives'))
    rows.push(docxFullWidthRow(fsd.objectives.map((o, i) => `${i + 1}. ${o}`).join('\n')))
  }

  if (fsd.definitionOfDone.length) {
    rows.push(docxSectionHeader('Definition of Done'))
    rows.push(docxFullWidthRow(fsd.definitionOfDone.map((d, i) => `${i + 1}. ${d}`).join('\n')))
  }

  // ── Scope ────────────────────────────────────────────────────────────────
  rows.push(docxSectionHeader('Scope'))
  alt = false
  rows.push(docxDataRow('In Scope',
    fsd.scope.inScope.length ? '• ' + fsd.scope.inScope.join('\n• ') : '–', alt)); alt = !alt
  rows.push(docxDataRow('Out of Scope',
    fsd.scope.outOfScope.length ? '• ' + fsd.scope.outOfScope.join('\n• ') : '–', alt))

  // ── Assumptions ──────────────────────────────────────────────────────────
  if (fsd.assumptions.length) {
    rows.push(docxSectionHeader('Key Assumptions'))
    rows.push(docxFullWidthRow(fsd.assumptions.map((a, i) => `${i + 1}. ${a}`).join('\n')))
  }

  // ── Demo Classification Legend ────────────────────────────────────────────
  if (fsd.demoClassificationLegend?.length) {
    rows.push(docxSectionHeader('Demo Classification Legend'))
    alt = false
    for (const e of fsd.demoClassificationLegend) {
      rows.push(docxDataRow(e.label, e.description, alt))
      alt = !alt
    }
  }

  // ── Design Principles ─────────────────────────────────────────────────────
  if (fsd.designPrinciples.length) {
    rows.push(docxSectionHeader('Design Principles'))
    rows.push(docxFullWidthRow(fsd.designPrinciples.map((p, i) => `${i + 1}. ${p}`).join('\n')))
  }

  // ── Stakeholders ─────────────────────────────────────────────────────────
  if (fsd.stakeholders.length) {
    rows.push(docxSectionHeader('Stakeholders & Roles'))
    alt = false
    for (const s of fsd.stakeholders) {
      const label = s.role ? `${s.name}\n(${s.role})` : s.name
      const value = [
        s.primaryGoals ? `Goals: ${s.primaryGoals}` : '',
        s.keyPermissions ? `Permissions: ${s.keyPermissions}` : '',
        s.notes ? `Notes: ${s.notes}` : '',
      ].filter(Boolean).join('\n') || '–'
      rows.push(docxDataRow(label, value, alt))
      alt = !alt
    }
  }

  // ── Solution Architecture ─────────────────────────────────────────────────
  if (fsd.solutionArchitecture.length) {
    rows.push(docxSectionHeader('Solution Architecture'))
    alt = false
    for (const a of fsd.solutionArchitecture) {
      rows.push(docxDataRow(a.capability, `${a.description}${a.demoNotes ? '\n[' + a.demoNotes + ']' : ''}`, alt))
      alt = !alt
    }
  }

  // ── Entities ─────────────────────────────────────────────────────────────
  if (fsd.entities?.length) {
    rows.push(docxSectionHeader('Entities (Data Objects)'))
    rows.push(docxFullWidthRow(fsd.entities.map(e => `• ${e.name}: ${e.description}`).join('\n')))
  }

  // ── Workflow ─────────────────────────────────────────────────────────────
  if (fsd.workflow) {
    const wf = fsd.workflow
    if (wf.stages.length) {
      rows.push(docxSectionHeader('End-to-End Workflow — Stage Model'))
      alt = false
      for (const s of wf.stages) {
        const value = [
          `Purpose: ${s.purpose}`,
          `Owner: ${s.typicalOwner}`,
          `Entry: ${s.entryTriggers}`,
          `Exit: ${s.exitCriteria}`,
          `SLA: ${s.defaultSla}`,
          `Next Actions: ${s.nextActionExamples}`,
        ].join('\n')
        rows.push(docxDataRow(s.name, value, alt))
        alt = !alt
      }
    }
    if (wf.allowedTransitions.length) {
      rows.push(docxSectionHeader('Allowed Transitions & Stage Skipping Prevention'))
      rows.push(docxFullWidthRow(wf.allowedTransitions.map(t => `• ${t}`).join('\n')))
    }
    if (wf.nextActionTypes.length || wf.nextActionRules.length) {
      rows.push(docxSectionHeader('Next Action Engine'))
      if (wf.nextActionTypes.length) {
        rows.push(docxFullWidthRow(wf.nextActionTypes.map(t => `• ${t}`).join('\n')))
      }
      if (wf.nextActionRules.length) {
        alt = false
        for (const r of wf.nextActionRules) {
          const value = [
            `Condition: ${r.condition}`,
            `Next Action: ${r.nextAction}`,
            `Owner: ${r.owner}`,
            `Due: ${r.due}`,
            `Rationale: ${r.rationale}`,
          ].join('\n')
          rows.push(docxDataRow(r.trigger, value, alt))
          alt = !alt
        }
      }
    }
    if (wf.stagnationRules.length) {
      rows.push(docxSectionHeader('Stagnation & SLA Monitoring'))
      rows.push(docxFullWidthRow(wf.stagnationRules.map(r => `• ${r}`).join('\n')))
    }
  }

  // ── Scenarios ─────────────────────────────────────────────────────────────
  if (fsd.scenarios?.length) {
    for (const sc of fsd.scenarios) {
      rows.push(docxSectionHeader(`Scenario ${sc.id}: ${sc.title}`))
      rows.push(docxFullWidthRow(sc.objective))
      alt = false
      rows.push(docxDataRow('Actors', sc.actors, alt)); alt = !alt
      if (sc.preconditions?.length) { rows.push(docxDataRow('Preconditions', '• ' + sc.preconditions.join('\n• '), alt)); alt = !alt }
      rows.push(docxDataRow('Path Flow', sc.pathFlow.map((s, i) => `${i + 1}. ${s}`).join('\n'), alt)); alt = !alt
      if (sc.governanceControls.length) { rows.push(docxDataRow('Governance', '• ' + sc.governanceControls.join('\n• '), alt)); alt = !alt }
      if (sc.demoClassification.length) {
        rows.push(docxDataRow('Demo Classification', sc.demoClassification.map(d => `${d.capability}: ${d.classification}`).join('\n'), alt))
      }
    }
  }

  // ── Functional Requirements ──────────────────────────────────────────────
  if (fsd.functionalRequirements.length) {
    rows.push(docxSectionHeader('Functional Requirements'))
    alt = false
    for (const r of fsd.functionalRequirements) {
      rows.push(docxDataRow(r.id, docxReqValue(r), alt))
      alt = !alt
    }
  }

  // ── Business Rules ───────────────────────────────────────────────────────
  if (fsd.businessRules.length) {
    rows.push(docxSectionHeader('Business Rules'))
    alt = false
    for (const r of fsd.businessRules) {
      rows.push(docxDataRow(r.id, docxReqValue(r), alt))
      alt = !alt
    }
  }

  // ── Non-Functional Requirements ──────────────────────────────────────────
  if (fsd.nonFunctionalRequirements.length) {
    rows.push(docxSectionHeader('Non-Functional Requirements'))
    alt = false
    for (const r of fsd.nonFunctionalRequirements) {
      rows.push(docxDataRow(r.id, docxReqValue(r), alt))
      alt = !alt
    }
  }

  // ── Integration Requirements ─────────────────────────────────────────────
  if (fsd.integrationRequirements.length) {
    rows.push(docxSectionHeader('Integration Requirements'))
    alt = false
    for (const r of fsd.integrationRequirements) {
      rows.push(docxDataRow(r.id, docxReqValue(r), alt))
      alt = !alt
    }
  }

  // ── Integration Inventory ─────────────────────────────────────────────────
  if (fsd.integrationInventory?.length) {
    rows.push(docxSectionHeader('Integration Inventory'))
    alt = false
    for (const i of fsd.integrationInventory) {
      const value = [
        `Purpose: ${i.purpose}`,
        `Data Exchanged: ${i.dataExchanged}`,
        `Demo Approach: ${i.demoApproach}`,
        `Key Notes: ${i.keyNotes}`,
      ].join('\n')
      rows.push(docxDataRow(i.name, value, alt))
      alt = !alt
    }
  }

  // ── Data Model ────────────────────────────────────────────────────────────
  if (fsd.dataModel?.length) {
    rows.push(docxSectionHeader('Data Model & Key Fields'))
    alt = false
    for (const g of fsd.dataModel) {
      rows.push(docxDataRow(g.entity, g.fields.map(f => `• ${f}`).join('\n'), alt))
      alt = !alt
    }
  }

  // ── UX & Cognitive Load ───────────────────────────────────────────────────
  if (fsd.ux) {
    rows.push(docxSectionHeader('UX & Cognitive Load'))
    if (fsd.ux.layoutPrinciples.length) {
      rows.push(docxFullWidthRow(fsd.ux.layoutPrinciples.map(p => `• ${p}`).join('\n')))
    }
    if (fsd.ux.workbenchComponents.length) {
      alt = false
      for (const c of fsd.ux.workbenchComponents) {
        rows.push(docxDataRow(c.component, `${c.description}\nStage Behaviour: ${c.stageBehaviour}`, alt))
        alt = !alt
      }
    }
    if (fsd.ux.accessibilityNotes.length) {
      rows.push(docxFullWidthRow(fsd.ux.accessibilityNotes.map(n => `• ${n}`).join('\n')))
    }
  }

  // ── Reporting & KPIs ─────────────────────────────────────────────────────
  if (fsd.reporting) {
    rows.push(docxSectionHeader('Reporting, Dashboards & Operational Metrics'))
    if (fsd.reporting.operationalDashboard.length) {
      rows.push(docxFullWidthRow(fsd.reporting.operationalDashboard.map(b => `• ${b}`).join('\n')))
    }
    if (fsd.reporting.capacityDashboard.length) {
      rows.push(docxFullWidthRow(fsd.reporting.capacityDashboard.map(b => `• ${b}`).join('\n')))
    }
    if (fsd.reporting.marketingAttribution?.length) {
      rows.push(docxFullWidthRow(fsd.reporting.marketingAttribution.map(b => `• ${b}`).join('\n')))
    }
    if (fsd.reporting.kpis.length) {
      alt = false
      for (const k of fsd.reporting.kpis) {
        const value = [
          `Definition: ${k.definition}`,
          `Target: ${k.target}`,
          `Action When Breached: ${k.actionWhenBreached}`,
        ].join('\n')
        rows.push(docxDataRow(k.name, value, alt))
        alt = !alt
      }
    }
  }

  // ── Demo Plan ─────────────────────────────────────────────────────────────
  if (fsd.demoPlan) {
    rows.push(docxSectionHeader('Demo Plan'))
    if (fsd.demoPlan.sampleData.length) {
      rows.push(docxFullWidthRow(fsd.demoPlan.sampleData.map(d => `• ${d}`).join('\n')))
    }
    if (fsd.demoPlan.walkthrough.length) {
      rows.push(docxFullWidthRow(fsd.demoPlan.walkthrough.map((s, i) => `${i + 1}. ${s}`).join('\n')))
    }
    if (fsd.demoPlan.evaluationMapping.length) {
      alt = false
      for (const e of fsd.demoPlan.evaluationMapping) {
        rows.push(docxDataRow(e.criterion, `Evidence: ${e.evidence}\nWhere to See: ${e.whereToSee}`, alt))
        alt = !alt
      }
    }
  }

  // ── Risks / Open Questions / Next Steps ───────────────────────────────────
  if (fsd.closure) {
    rows.push(docxSectionHeader('Risks, Open Questions & Next Steps'))
    if (fsd.closure.risks.length) {
      rows.push(docxFullWidthRow('Risks:\n' + fsd.closure.risks.map(r => `• ${r}`).join('\n')))
    }
    if (fsd.closure.openQuestions.length) {
      rows.push(docxFullWidthRow('Open Questions:\n' + fsd.closure.openQuestions.map(q => `• ${q}`).join('\n')))
    }
    if (fsd.closure.nextSteps.length) {
      rows.push(docxFullWidthRow('Next Steps:\n' + fsd.closure.nextSteps.map(s => `• ${s}`).join('\n')))
    }
  }

  // ── Open Items ───────────────────────────────────────────────────────────
  if (fsd.openItems.length) {
    rows.push(docxSectionHeader('Open Items'))
    alt = false
    for (const o of fsd.openItems) {
      rows.push(docxDataRow(`${o.id} — ${o.raisedBy} [${o.priority}]`, o.item, alt))
      alt = !alt
    }
  }

  // ── Sign-off ─────────────────────────────────────────────────────────────
  if (fsd.signOff.length) {
    rows.push(docxSectionHeader('Sign-off'))
    alt = false
    for (const s of fsd.signOff) {
      rows.push(docxDataRow(
        `${s.name} (${s.role})`,
        'Date: _____________________   Signature: _____________________',
        alt,
      ))
      alt = !alt
    }
  }

  const mainTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: TABLE_BORDERS,
    rows,
  })

  const document = new Document({
    sections: [{
      properties: {
        page: {
          margin: {
            top: PAGE_MARGIN_TWIPS,
            right: PAGE_MARGIN_TWIPS,
            bottom: PAGE_MARGIN_TWIPS + 283,
            left: PAGE_MARGIN_TWIPS,
          },
        },
      },
      footers: { default: docxFooter() },
      children: [mainTable],
    }],
  })

  const blob = await Packer.toBlob(document)
  return saveBinary(
    fsdFileName(fsd, 'docx'),
    await blob.arrayBuffer(),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  )
}

// ── PDF helpers ───────────────────────────────────────────────────────────────

function pdfSectionBar(doc: jsPDF, title: string, y: number): number {
  if (y + 20 > 282) { doc.addPage(); y = PDF_MARGIN }
  doc.setFillColor(...PDF_BLUE)
  doc.rect(PDF_MARGIN, y, PDF_INNER_W, 9, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(PDF_HEADER_SIZE)
  doc.setTextColor(255, 255, 255)
  doc.text(title, 105, y + 6, { align: 'center' })
  doc.setTextColor(...PDF_TEXT)
  doc.setFont('helvetica', 'normal')
  ;(doc as any).lastAutoTable = { finalY: y + 9 }
  return y + 9
}

function pdfLabelValueTable(doc: jsPDF, rows: [string, string][], y: number) {
  autoTable(doc, {
    startY: y,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: tableBodyStyle(),
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: PDF_LABEL_W, valign: 'middle' },
      1: { cellWidth: PDF_VALUE_W, valign: 'middle' },
    },
    body: rows,
    tableLineColor: PDF_BORDER,
    tableLineWidth: 0.25,
    willDrawCell: (data: any) => {
      if (data.section !== 'body') return
      if (data.column.index === 0) {
        data.cell.styles.fillColor = PDF_LABEL_BG
      } else {
        data.cell.styles.fillColor = data.row.index % 2 === 0 ? [255, 255, 255] : PDF_ALT_ROW
      }
    },
  })
}

function pdfFullRow(doc: jsPDF, text: string, y: number) {
  autoTable(doc, {
    startY: y,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: { ...tableBodyStyle(), cellPadding: { top: 3.5, bottom: 3.5, left: 5, right: 5 } },
    body: [[text]],
    tableLineColor: PDF_BORDER,
    tableLineWidth: 0.25,
  })
}

function pdfNColumnTable(
  doc: jsPDF,
  head: string[],
  rows: string[][],
  y: number,
  opts: { firstColAsLabel?: boolean } = {},
) {
  const colW = PDF_INNER_W / head.length
  autoTable(doc, {
    startY: y,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: tableBodyStyle(),
    headStyles: { fillColor: PDF_LABEL_BG, textColor: PDF_TEXT, fontStyle: 'bold', fontSize: PDF_BODY_SIZE },
    columnStyles: Object.fromEntries(head.map((_, i) => [i, { cellWidth: colW }])),
    head: [head],
    body: rows,
    tableLineColor: PDF_BORDER,
    tableLineWidth: 0.25,
    willDrawCell: (data: any) => {
      if (data.section !== 'body') return
      if (opts.firstColAsLabel && data.column.index === 0) {
        data.cell.styles.fillColor = PDF_LABEL_BG
      } else {
        data.cell.styles.fillColor = data.row.index % 2 === 0 ? [255, 255, 255] : PDF_ALT_ROW
      }
    },
  })
}

function pdfThreeColumnTable(doc: jsPDF, head: [string, string, string], rows: [string, string, string][], y: number) {
  pdfNColumnTable(doc, head, rows, y)
}

function pdfFourColumnTable(doc: jsPDF, head: [string, string, string, string], rows: [string, string, string, string][], y: number) {
  pdfNColumnTable(doc, head, rows, y, { firstColAsLabel: true })
}

function tableBodyStyle() {
  return {
    fontSize: PDF_BODY_SIZE,
    cellPadding: { top: 2.5, bottom: 2.5, left: 3.5, right: 3.5 },
    valign: 'top' as const,
    textColor: PDF_TEXT,
  }
}

function pdfY(doc: jsPDF): number {
  return ((doc as any).lastAutoTable?.finalY ?? PDF_MARGIN) as number
}

function addPdfFooters(doc: jsPDF) {
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(PDF_SMALL_SIZE)
    doc.setTextColor(...PDF_GREY_TEXT)
    doc.text(`Page ${page} of ${pages}`, 105, 291, { align: 'center' })
    doc.setTextColor(...PDF_TEXT)
  }
}

function reqRow(r: FSDRequirement): [string, string] {
  const ac = r.acceptanceCriteria.length ? '\nAC: ' + r.acceptanceCriteria.join('; ') : ''
  const scenario = r.scenario ? `\nScenario: ${r.scenario}` : ''
  const demo = r.demoClassification ? `\nDemo: ${r.demoClassification}` : ''
  const notes = r.notes ? `\nNotes: ${r.notes}` : ''
  return [r.id, `${r.description}${ac}\nPriority: ${r.priority}${scenario}${demo}${notes}`]
}

// ── DOCX helpers ──────────────────────────────────────────────────────────────

function docxFooter(): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text: 'Page ', color: '888888', size: 14 }),
          new TextRun({ children: [PageNumber.CURRENT], color: '888888', size: 14 }),
          new TextRun({ text: ' of ', color: '888888', size: 14 }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], color: '888888', size: 14 }),
        ],
      }),
    ],
  })
}

function docxSectionHeader(text: string): TableRow {
  return new TableRow({
    height: { value: 300, rule: HeightRule.ATLEAST },
    children: [
      new TableCell({
        columnSpan: 2,
        shading: { fill: DOCX_BLUE },
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text, color: 'FFFFFF', bold: true, size: 22 })],
          }),
        ],
      }),
    ],
  })
}

function docxDataRow(label: string, value: string, alt = false): TableRow {
  const contentBg = alt ? DOCX_ALT_BG : 'FFFFFF'
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 28, type: WidthType.PERCENTAGE },
        shading: { fill: DOCX_LABEL_BG },
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: [
          new Paragraph({
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: label, bold: true, color: '1F2937', size: 18 })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 72, type: WidthType.PERCENTAGE },
        shading: { fill: contentBg },
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: splitLines(value, 18),
      }),
    ],
  })
}

function docxFullWidthRow(value: string): TableRow {
  return new TableRow({
    children: [
      new TableCell({
        columnSpan: 2,
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: splitLines(value, 18),
      }),
    ],
  })
}

function docxReqValue(r: FSDRequirement): string {
  const ac = r.acceptanceCriteria.length ? '\n' + r.acceptanceCriteria.join('\n') : ''
  const scenario = r.scenario ? `\nScenario: ${r.scenario}` : ''
  const demo = r.demoClassification ? `\nDemo: ${r.demoClassification}` : ''
  const notes = r.notes ? `\nNotes: ${r.notes}` : ''
  return `${r.description}${ac}${scenario}${demo}${notes}`
}

function splitLines(text: string, size = 18): Paragraph[] {
  return (text || '–').split('\n').map(line => new Paragraph({
    spacing: { before: 0, after: 0 },
    children: [new TextRun({ text: line.trim(), color: '111111', size })],
  }))
}

// ── Shared helpers ────────────────────────────────────────────────────────────

async function saveBinary(fileName: string, content: ArrayBuffer, type: string): Promise<string | undefined> {
  const { invoke, isTauri } = await import('@tauri-apps/api/core')
  if (isTauri()) {
    return invoke<string>('save_export_file', {
      fileName,
      contentBase64: arrayBufferToBase64(content),
    })
  }
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
  return fileName
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  bytes.forEach(byte => { binary += String.fromCharCode(byte) })
  return btoa(binary)
}
