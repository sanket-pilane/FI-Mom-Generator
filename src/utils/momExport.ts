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
import { formatAttendees, sanitizeMOMFileName, formatMOMAsText, formatMOMAsMarkdown, type GeneratedMOM, type MOMActionItem } from './momFormatter'

// ── Shared constants ────────────────────────────────────────────────────────
const PDF_MARGIN = 18
const PDF_INNER_W = 174
const PDF_LABEL_W = 38
const PDF_VALUE_W = PDF_INNER_W - PDF_LABEL_W
const PDF_BLUE: [number, number, number] = [11, 93, 153]
const PDF_LABEL_BG: [number, number, number] = [245, 247, 250]
const PDF_BORDER: [number, number, number] = [85, 85, 85]
const PDF_TEXT: [number, number, number] = [17, 17, 17]
const PDF_GREY_TEXT: [number, number, number] = [110, 110, 110]

const DOCX_BLUE = '0B5D99'
const DOCX_LABEL_BG = 'F5F7FA'
const DOCX_BORDER = { style: BorderStyle.SINGLE, size: 6, color: '555555' }
const TABLE_BORDERS = { top: DOCX_BORDER, bottom: DOCX_BORDER, left: DOCX_BORDER, right: DOCX_BORDER, insideH: DOCX_BORDER, insideV: DOCX_BORDER }
const CELL_MARGINS = { top: 80, bottom: 80, left: 80, right: 80 }

// ── PDF export ──────────────────────────────────────────────────────────────

export async function exportMOMToPDF(mom: GeneratedMOM) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const m = mom.metadata ?? ({} as GeneratedMOM['metadata'])

  let y = PDF_MARGIN

  // ── Document Title ─────────────────────────────────────────────────────
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(22)
  doc.setTextColor(...PDF_TEXT)
  doc.text(m.title || 'Minutes of Meeting', 105, y + 5, { align: 'center' })
  y += 18

  // ── Meeting Details ────────────────────────────────────────────────────
  y = pdfSectionBar(doc, 'Meeting Details', y)
  pdfLabelValueTable(doc, [
    ['Meeting Title', m.title || '–'],
    ['Meeting date and time', joinDatetime(m.date, m.date_time)],
    ['Mode', m.mode || '–'],
    ['Meeting Recording', m.meeting_recording || '–'],
    ['Meeting attendees', formatAttendees(m.attendees ?? [])],
    ['Agenda', mom.agenda_items?.join(', ') || '–'],
    ...(m.facilitator ? [['Facilitator', m.facilitator] as [string, string]] : []),
    ...(m.duration ? [['Duration', m.duration] as [string, string]] : []),
  ], y)

  // ── Executive Summary ──────────────────────────────────────────────────
  if (mom.executive_summary) {
    y = pdfSectionBar(doc, 'Executive Summary', pdfY(doc))
    pdfFullRow(doc, mom.executive_summary, y)
  }

  // ── Points Discussed ───────────────────────────────────────────────────
  if (mom.key_discussions?.length) {
    y = pdfSectionBar(doc, 'Points Discussed', pdfY(doc))
    pdfLabelValueTable(doc, mom.key_discussions.map(d => [
      d.topic,
      d.outcome ? `${d.summary}\nOutcome: ${d.outcome}` : d.summary,
    ] as [string, string]), y)
  }

  // ── Decisions (label/value row, not section header per reference) ──────
  if (mom.decisions?.length) {
    const decisionsText = mom.decisions
      .map(d => `${d.decision} (By: ${d.decided_by}) - ${d.rationale}`)
      .join('\n')
    pdfLabelValueTable(doc, [['Decisions', decisionsText]], pdfY(doc))
  }

  // ── Action Items (grouped) ─────────────────────────────────────────────
  const actionGroups = groupActionItems(mom.action_items ?? [])
  for (const [group, items] of Object.entries(actionGroups)) {
    y = pdfSectionBar(doc, `Action items for ${group}`, pdfY(doc))
    pdfActionTable(doc, items, y)
  }

  // ── Risks & Concerns ──────────────────────────────────────────────────
  if (mom.risks_and_concerns?.length) {
    y = pdfSectionBar(doc, 'Risks & Concerns', pdfY(doc))
    pdfLabelValueTable(doc, mom.risks_and_concerns.map(r => {
      const details = [r.raised_by && `Raised by: ${r.raised_by}`, r.impact && `Impact: ${r.impact}`].filter(Boolean).join('\n')
      return [r.risk, details || '–'] as [string, string]
    }), y)
  }

  // ── Next Steps ─────────────────────────────────────────────────────────
  if (mom.next_steps) {
    y = pdfSectionBar(doc, 'Next Steps', pdfY(doc))
    pdfFullRow(doc, mom.next_steps, y)
  }

  // ── Next Meeting ───────────────────────────────────────────────────────
  pdfLabelValueTable(doc, [['Next Meeting', mom.next_meeting || 'Not decided']], pdfY(doc))

  addPdfFooters(doc)
  return saveBinary(sanitizeMOMFileName(mom, 'pdf'), doc.output('arraybuffer'), 'application/pdf')
}

// ── DOCX export ─────────────────────────────────────────────────────────────

export async function exportMOMToDOCX(mom: GeneratedMOM) {
  const m = mom.metadata ?? ({} as GeneratedMOM['metadata'])
  const actionGroups = groupActionItems(mom.action_items ?? [])

  const rows: TableRow[] = []

  // ── Meeting Details ────────────────────────────────────────────────────
  rows.push(docxSectionHeader('Meeting Details'))
  rows.push(docxDataRow('Meeting Title', m.title || '–'))
  rows.push(docxDataRow('Meeting date and time', joinDatetime(m.date, m.date_time)))
  rows.push(docxDataRow('Mode', m.mode || '–'))
  rows.push(docxDataRow('Meeting Recording', m.meeting_recording || '–'))
  rows.push(docxDataRow('Meeting attendees', formatAttendees(m.attendees ?? [])))
  rows.push(docxDataRow('Agenda', mom.agenda_items?.join(', ') || '–'))
  if (m.facilitator) rows.push(docxDataRow('Facilitator', m.facilitator))
  if (m.duration) rows.push(docxDataRow('Duration', m.duration))
  if (m.meeting_type) rows.push(docxDataRow('Meeting Type', m.meeting_type))

  // ── Executive Summary ──────────────────────────────────────────────────
  if (mom.executive_summary) {
    rows.push(docxSectionHeader('Executive Summary'))
    rows.push(docxFullWidthRow(mom.executive_summary))
  }

  // ── Points Discussed ───────────────────────────────────────────────────
  if (mom.key_discussions?.length) {
    rows.push(docxSectionHeader('Points Discussed'))
    for (const d of mom.key_discussions) {
      rows.push(docxDataRow(d.topic, d.outcome ? `${d.summary}\nOutcome: ${d.outcome}` : d.summary))
    }
  }

  // ── Decisions (single label/value row per reference) ───────────────────
  if (mom.decisions?.length) {
    const decisionsText = mom.decisions
      .map(d => `${d.decision} (By: ${d.decided_by}) - ${d.rationale}`)
      .join('\n')
    rows.push(docxDataRow('Decisions', decisionsText))
  }

  // ── Action Items ───────────────────────────────────────────────────────
  for (const [group, items] of Object.entries(actionGroups)) {
    rows.push(docxSectionHeader(`Action items for ${group}`))
    for (const item of items) {
      rows.push(docxActionRow(item))
    }
  }

  // ── Risks & Concerns ──────────────────────────────────────────────────
  if (mom.risks_and_concerns?.length) {
    rows.push(docxSectionHeader('Risks & Concerns'))
    for (const r of mom.risks_and_concerns) {
      const details = [r.raised_by && `Raised by: ${r.raised_by}`, r.impact && `Impact: ${r.impact}`].filter(Boolean).join('\n')
      rows.push(docxDataRow(r.risk, details || '–'))
    }
  }

  // ── Next Steps ─────────────────────────────────────────────────────────
  if (mom.next_steps) {
    rows.push(docxSectionHeader('Next Steps'))
    rows.push(docxFullWidthRow(mom.next_steps))
  }

  // ── Next Meeting (label/value) ─────────────────────────────────────────
  rows.push(docxDataRow('Next Meeting', mom.next_meeting || 'Not decided'))

  const mainTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: TABLE_BORDERS,
    rows,
  })

  const titleParagraph = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 200, after: 400 },
    children: [new TextRun({ text: m.title || 'Minutes of Meeting', bold: true, size: 48 })],
  })

  const document = new Document({
    sections: [{
      footers: { default: docxFooter() },
      children: [titleParagraph, mainTable],
    }],
  })

  const blob = await Packer.toBlob(document)
  return saveBinary(sanitizeMOMFileName(mom, 'docx'), await blob.arrayBuffer(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
}

export async function copyMOMToClipboard(mom: GeneratedMOM) {
  await navigator.clipboard.writeText(formatMOMAsText(mom))
}

export async function copyMOMAsMarkdown(mom: GeneratedMOM) {
  await navigator.clipboard.writeText(formatMOMAsMarkdown(mom))
}

// ── PDF helpers ──────────────────────────────────────────────────────────────

function pdfSectionBar(doc: jsPDF, title: string, y: number): number {
  if (y + 22 > 280) { doc.addPage(); y = PDF_MARGIN }
  doc.setFillColor(...PDF_BLUE)
  doc.rect(PDF_MARGIN, y, PDF_INNER_W, 10, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(255, 255, 255)
  doc.text(title, 105, y + 6.8, { align: 'center' })
  doc.setTextColor(...PDF_TEXT)
  doc.setFont('helvetica', 'normal')
  ;(doc as any).lastAutoTable = { finalY: y + 10 }
  return y + 10
}

function pdfLabelValueTable(doc: jsPDF, rows: [string, string][], y: number) {
  autoTable(doc, {
    startY: y,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: tableBodyStyle(),
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: PDF_LABEL_W, fillColor: PDF_LABEL_BG, valign: 'middle' },
      1: { cellWidth: PDF_VALUE_W, valign: 'middle' },
    },
    body: rows,
    tableLineColor: PDF_BORDER,
    tableLineWidth: 0.3,
  })
}

function pdfFullRow(doc: jsPDF, text: string, y: number) {
  autoTable(doc, {
    startY: y,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: { ...tableBodyStyle(), cellPadding: { top: 4, bottom: 4, left: 5, right: 5 } },
    body: [[text]],
    tableLineColor: PDF_BORDER,
    tableLineWidth: 0.3,
  })
}

function pdfActionTable(doc: jsPDF, items: MOMActionItem[], y: number) {
  autoTable(doc, {
    startY: y,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: tableBodyStyle(),
    columnStyles: {
      0: { cellWidth: PDF_LABEL_W, halign: 'center', valign: 'middle', fillColor: PDF_LABEL_BG, fontStyle: 'bold' },
      1: { cellWidth: PDF_VALUE_W, valign: 'middle' },
    },
    body: items.map(item => {
      const lines = [item.task || '–']
      if (item.owner) lines.push(`Owner: ${item.owner}`)
      if (item.due_date) lines.push(`Due: ${item.due_date}`)
      lines.push(`Priority: ${(item.priority || 'medium').toLowerCase()}`)

      const p = (item.priority || '').toLowerCase()
      const color: [number, number, number] = p === 'high' ? [239, 68, 68] : p === 'low' ? [16, 185, 129] : [245, 158, 11]

      return [
        { content: String(item.serial), styles: { textColor: color } },
        lines.join('\n')
      ]
    }),
    tableLineColor: PDF_BORDER,
    tableLineWidth: 0.3,
  })
}

function tableBodyStyle() {
  return {
    fontSize: 10,
    cellPadding: { top: 3, bottom: 3, left: 4, right: 4 },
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
    doc.setFontSize(8.5)
    doc.setTextColor(...PDF_GREY_TEXT)
    doc.text(`Page ${page} of ${pages}`, 105, 290, { align: 'center' })
    doc.setTextColor(...PDF_TEXT)
  }
}

// ── DOCX helpers ─────────────────────────────────────────────────────────────

function docxFooter(): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text: 'Page ', color: '888888', size: 16 }),
          new TextRun({ children: [PageNumber.CURRENT], color: '888888', size: 16 }),
          new TextRun({ text: ' of ', color: '888888', size: 16 }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], color: '888888', size: 16 }),
        ],
      }),
    ],
  })
}

function docxSectionHeader(text: string): TableRow {
  return new TableRow({
    height: { value: 360, rule: HeightRule.ATLEAST },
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
            children: [new TextRun({ text, color: 'FFFFFF', bold: true, size: 48 })],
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
        width: { size: 22, type: WidthType.PERCENTAGE },
        shading: { fill: DOCX_LABEL_BG },
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: [
          new Paragraph({
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: label, bold: true, color: '111111', size: 20 })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 78, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: splitLines(value),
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
        children: splitLines(value),
      }),
    ],
  })
}

function docxActionRow(item: MOMActionItem): TableRow {
  const lines = [item.task || '–']
  if (item.owner) lines.push(`Owner: ${item.owner}`)
  if (item.due_date) lines.push(`Due: ${item.due_date}`)
  lines.push(`Priority: ${(item.priority || 'medium').toLowerCase()}`)

  return new TableRow({
    children: [
      new TableCell({
        width: { size: 22, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: String(item.serial), color: '111111', size: 20 })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 78, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: lines.map(line => {
          if (line.startsWith('Priority:')) {
            const p = (item.priority || '').toLowerCase()
            const color = p === 'high' ? 'EF4444' : p === 'low' ? '10B981' : 'F59E0B'
            return new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [new TextRun({ text: line, color, size: 20 })],
            })
          }
          return new Paragraph({
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: line, color: '111111', size: 20 })],
          })
        }),
      }),
    ],
  })
}

function splitLines(text: string): Paragraph[] {
  return (text || '–').split('\n').map(line => new Paragraph({
    spacing: { before: 0, after: 0 },
    children: [new TextRun({ text: line.trim(), color: '111111', size: 20 })],
  }))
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
