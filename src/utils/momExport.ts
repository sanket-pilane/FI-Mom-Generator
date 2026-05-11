import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import { formatAttendees, sanitizeMOMFileName, formatMOMAsText, type GeneratedMOM, type MOMActionItem } from './momFormatter'

// ── Shared constants ────────────────────────────────────────────────────────
const PDF_MARGIN = 20
const PDF_LABEL_W = 52
const PDF_VALUE_W = 118
const PDF_BLUE: [number, number, number] = [26, 88, 161]
const PDF_LABEL_BG: [number, number, number] = [245, 247, 250]
const DOCX_BLUE = '1A58A1'
const DOCX_LABEL_BG = 'F5F7FA'
const DOCX_BORDER = { style: BorderStyle.SINGLE, size: 1, color: 'D2DAE6' }
const TABLE_BORDERS = { top: DOCX_BORDER, bottom: DOCX_BORDER, left: DOCX_BORDER, right: DOCX_BORDER, insideH: DOCX_BORDER, insideV: DOCX_BORDER }

// ── PDF export ──────────────────────────────────────────────────────────────

export async function exportMOMToPDF(mom: GeneratedMOM) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const m = mom.metadata

  // ── Meeting Details ────────────────────────────────────────────────────
  pdfSectionBar(doc, 'Meeting Details', PDF_MARGIN)
  autoTable(doc, {
    startY: pdfY(doc),
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: tableBodyStyle(),
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: PDF_LABEL_W, fillColor: PDF_LABEL_BG }, 1: { cellWidth: PDF_VALUE_W } },
    body: [
      ['Meeting Title', m.title || '–'],
      ['Meeting Type', m.meeting_type || '–'],
      ['Date & Time', joinDatetime(m.date, m.date_time)],
      ['Mode', m.mode || '–'],
      ['Recording', m.meeting_recording || '–'],
      ...(m.facilitator ? [['Facilitator', m.facilitator] as [string, string]] : []),
      ...(m.duration ? [['Duration', m.duration] as [string, string]] : []),
      ['Attendees', formatAttendees(m.attendees)],
      ['Agenda', mom.agenda_items.join(', ') || '–'],
    ],
    tableLineColor: [210, 218, 230],
    tableLineWidth: 0.25,
  })

  // ── Executive Summary ──────────────────────────────────────────────────
  if (mom.executive_summary) {
    pdfSectionBar(doc, 'Executive Summary', pdfY(doc) + 7)
    autoTable(doc, {
      startY: pdfY(doc),
      margin: { left: PDF_MARGIN, right: PDF_MARGIN },
      styles: tableBodyStyle(),
      body: [[mom.executive_summary]],
      tableLineColor: [210, 218, 230],
      tableLineWidth: 0.25,
    })
  }

  // ── Key Discussions ────────────────────────────────────────────────────
  if (mom.key_discussions.length) {
    pdfSectionBar(doc, 'Key Discussions', pdfY(doc) + 7)
    const body: [string, string][] = mom.key_discussions.map(d => [
      d.topic,
      d.outcome ? `${d.summary}\nOutcome: ${d.outcome}` : d.summary,
    ])
    autoTable(doc, {
      startY: pdfY(doc),
      margin: { left: PDF_MARGIN, right: PDF_MARGIN },
      styles: tableBodyStyle(),
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: PDF_LABEL_W, fillColor: PDF_LABEL_BG }, 1: { cellWidth: PDF_VALUE_W } },
      body,
      tableLineColor: [210, 218, 230],
      tableLineWidth: 0.25,
    })
  }

  // ── Decisions ──────────────────────────────────────────────────────────
  if (mom.decisions.length) {
    pdfSectionBar(doc, 'Decisions', pdfY(doc) + 7)
    autoTable(doc, {
      startY: pdfY(doc),
      margin: { left: PDF_MARGIN, right: PDF_MARGIN },
      styles: tableBodyStyle(),
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: PDF_LABEL_W, fillColor: PDF_LABEL_BG }, 1: { cellWidth: PDF_VALUE_W } },
      body: mom.decisions.map(d => [d.decision, `By: ${d.decided_by}\n${d.rationale}`] as [string, string]),
      tableLineColor: [210, 218, 230],
      tableLineWidth: 0.25,
    })
  }

  // ── Action Items (grouped) ─────────────────────────────────────────────
  const actionGroups = groupActionItems(mom.action_items)
  for (const [group, items] of Object.entries(actionGroups)) {
    pdfSectionBar(doc, `Action Items – ${group}`, pdfY(doc) + 7)
    pdfActionTable(doc, items, pdfY(doc))
  }

  // ── Risks & Concerns ──────────────────────────────────────────────────
  if (mom.risks_and_concerns.length) {
    pdfSectionBar(doc, 'Risks & Concerns', pdfY(doc) + 7)
    autoTable(doc, {
      startY: pdfY(doc),
      margin: { left: PDF_MARGIN, right: PDF_MARGIN },
      styles: tableBodyStyle(),
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: PDF_LABEL_W, fillColor: PDF_LABEL_BG }, 1: { cellWidth: PDF_VALUE_W } },
      body: mom.risks_and_concerns.map(r => {
        const details = [r.raised_by && `Raised by: ${r.raised_by}`, r.impact && `Impact: ${r.impact}`].filter(Boolean).join('\n')
        return [r.risk, details || '–'] as [string, string]
      }),
      tableLineColor: [210, 218, 230],
      tableLineWidth: 0.25,
    })
  }

  // ── Next Steps ─────────────────────────────────────────────────────────
  if (mom.next_steps) {
    pdfSectionBar(doc, 'Next Steps', pdfY(doc) + 7)
    autoTable(doc, {
      startY: pdfY(doc),
      margin: { left: PDF_MARGIN, right: PDF_MARGIN },
      styles: tableBodyStyle(),
      body: [[mom.next_steps]],
      tableLineColor: [210, 218, 230],
      tableLineWidth: 0.25,
    })
  }

  // ── Next Meeting ───────────────────────────────────────────────────────
  pdfSectionBar(doc, 'Next Meeting', pdfY(doc) + 7)
  autoTable(doc, {
    startY: pdfY(doc),
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: tableBodyStyle(),
    body: [[mom.next_meeting || 'Not decided']],
    tableLineColor: [210, 218, 230],
    tableLineWidth: 0.25,
  })

  addPdfFooters(doc)
  return saveBinary(sanitizeMOMFileName(mom, 'pdf'), doc.output('arraybuffer'), 'application/pdf')
}

// ── DOCX export ─────────────────────────────────────────────────────────────

export async function exportMOMToDOCX(mom: GeneratedMOM) {
  const m = mom.metadata
  const actionGroups = groupActionItems(mom.action_items)

  const detailRows: TableRow[] = [
    docxHeaderRow('Meeting Details'),
    docxDataRow('Meeting Title', m.title || '–'),
    docxDataRow('Meeting Type', m.meeting_type || '–'),
    docxDataRow('Date & Time', joinDatetime(m.date, m.date_time)),
    docxDataRow('Mode', m.mode || '–'),
    docxDataRow('Recording', m.meeting_recording || '–'),
    ...(m.facilitator ? [docxDataRow('Facilitator', m.facilitator)] : []),
    ...(m.duration ? [docxDataRow('Duration', m.duration)] : []),
    docxDataRow('Attendees', formatAttendees(m.attendees)),
    docxDataRow('Agenda', mom.agenda_items.join(', ') || '–'),
  ]

  const summaryRows: TableRow[] = mom.executive_summary
    ? [docxHeaderRow('Executive Summary'), docxDataRow('', mom.executive_summary)]
    : []

  const discussionRows: TableRow[] = mom.key_discussions.length
    ? [
        docxHeaderRow('Key Discussions'),
        ...mom.key_discussions.map(d =>
          docxDataRow(d.topic, d.outcome ? `${d.summary}\nOutcome: ${d.outcome}` : d.summary)
        ),
      ]
    : []

  const decisionRows: TableRow[] = mom.decisions.length
    ? [
        docxHeaderRow('Decisions'),
        ...mom.decisions.map(d => docxDataRow(d.decision, `By: ${d.decided_by}\n${d.rationale}`)),
      ]
    : []

  const actionRows: TableRow[] = Object.entries(actionGroups).flatMap(([group, items]) => [
    docxHeaderRow(`Action Items – ${group}`),
    ...items.map(item => docxActionRow(item)),
  ])

  const riskRows: TableRow[] = mom.risks_and_concerns.length
    ? [
        docxHeaderRow('Risks & Concerns'),
        ...mom.risks_and_concerns.map(r => {
          const details = [r.raised_by && `Raised by: ${r.raised_by}`, r.impact && `Impact: ${r.impact}`].filter(Boolean).join('\n')
          return docxDataRow(r.risk, details || '–')
        }),
      ]
    : []

  const nextStepsRows: TableRow[] = mom.next_steps
    ? [docxHeaderRow('Next Steps'), docxDataRow('', mom.next_steps)]
    : []

  const nextMeetingRows: TableRow[] = [
    docxHeaderRow('Next Meeting'),
    docxDataRow('', mom.next_meeting || 'Not decided'),
  ]

  const allRows: TableRow[] = [
    ...detailRows,
    ...summaryRows,
    ...discussionRows,
    ...decisionRows,
    ...actionRows,
    ...riskRows,
    ...nextStepsRows,
    ...nextMeetingRows,
  ]

  const document = new Document({
    sections: [{
      footers: {
        default: new Footer({
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Generated by FI MOM', color: '888888', size: 16 })] })],
        }),
      },
      children: [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: TABLE_BORDERS,
          rows: allRows,
        }),
      ],
    }],
  })

  const blob = await Packer.toBlob(document)
  return saveBinary(sanitizeMOMFileName(mom, 'docx'), await blob.arrayBuffer(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
}

export async function copyMOMToClipboard(mom: GeneratedMOM) {
  await navigator.clipboard.writeText(formatMOMAsText(mom))
}

// ── PDF helpers ──────────────────────────────────────────────────────────────

function pdfSectionBar(doc: jsPDF, title: string, y: number): number {
  if (y + 20 > 277) { doc.addPage(); y = PDF_MARGIN }
  doc.setFillColor(...PDF_BLUE)
  doc.rect(PDF_MARGIN, y, 170, 7, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(255, 255, 255)
  doc.text(title, PDF_MARGIN + 3, y + 5)
  doc.setTextColor(0, 0, 0)
  doc.setFont('helvetica', 'normal')
  return y + 7
}

function pdfActionTable(doc: jsPDF, items: MOMActionItem[], y: number) {
  autoTable(doc, {
    startY: y,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: tableBodyStyle(),
    columnStyles: {
      0: { cellWidth: 10, halign: 'center', fontStyle: 'bold', fillColor: PDF_LABEL_BG },
      1: { cellWidth: 160 },
    },
    body: items.map(item => {
      const details = [`Owner: ${item.owner}`, `Priority: ${item.priority}`, item.due_date && `Due: ${item.due_date}`]
        .filter(Boolean)
        .join(' | ')
      return [String(item.serial), `${item.task}\n${details}`]
    }),
    tableLineColor: [210, 218, 230],
    tableLineWidth: 0.25,
  })
}

function tableBodyStyle() {
  return { fontSize: 9.5, cellPadding: { top: 2.5, bottom: 2.5, left: 4, right: 4 }, valign: 'top' as const }
}

function pdfY(doc: jsPDF): number {
  return ((doc as any).lastAutoTable?.finalY ?? PDF_MARGIN) as number
}

function addPdfFooters(doc: jsPDF) {
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(130, 130, 130)
    doc.text(`Generated by MOM AI | Page ${page} of ${pages}`, 105, 287, { align: 'center' })
    doc.setTextColor(0, 0, 0)
  }
}

// ── DOCX helpers ─────────────────────────────────────────────────────────────

function docxHeaderRow(text: string): TableRow {
  return new TableRow({
    children: [
      new TableCell({
        columnSpan: 2,
        shading: { fill: DOCX_BLUE },
        borders: TABLE_BORDERS,
        children: [
          new Paragraph({
            children: [new TextRun({ text, color: 'FFFFFF', bold: true, size: 22 })],
          }),
        ],
      }),
    ],
  })
}

function docxDataRow(label: string, value: string): TableRow {
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 28, type: WidthType.PERCENTAGE },
        shading: { fill: DOCX_LABEL_BG },
        borders: TABLE_BORDERS,
        children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, size: 20 })] })],
      }),
      new TableCell({
        width: { size: 72, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDERS,
        children: splitLines(value),
      }),
    ],
  })
}

function docxActionRow(item: MOMActionItem): TableRow {
  const details = [`Owner: ${item.owner}`, `Priority: ${item.priority}`, item.due_date && `Due: ${item.due_date}`]
    .filter(Boolean)
    .join(' | ')
  return new TableRow({
    children: [
      new TableCell({
        width: { size: 8, type: WidthType.PERCENTAGE },
        shading: { fill: DOCX_LABEL_BG },
        borders: TABLE_BORDERS,
        children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: String(item.serial), bold: true, size: 20 })] })],
      }),
      new TableCell({
        width: { size: 92, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDERS,
        children: splitLines(`${item.task}\n${details}`),
      }),
    ],
  })
}

function splitLines(text: string): Paragraph[] {
  return (text || '–').split('\n').map(line => new Paragraph({ children: [new TextRun({ text: line.trim(), size: 20 })] }))
}

// ── Shared helpers ───────────────────────────────────────────────────────────

function groupActionItems(items: MOMActionItem[]): Record<string, MOMActionItem[]> {
  const groups: Record<string, MOMActionItem[]> = {}
  items.forEach(item => {
    const key = item.group || 'General'
    if (!groups[key]) groups[key] = []
    groups[key].push(item)
  })
  return groups
}

function joinDatetime(date?: string, time?: string): string {
  const parts = [date, time].filter(v => v?.trim())
  return parts.length ? parts.join(', ') : '–'
}

async function saveBinary(fileName: string, content: ArrayBuffer, type: string) {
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

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  bytes.forEach(byte => { binary += String.fromCharCode(byte) })
  return btoa(binary)
}
