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

// ── PDF constants ────────────────────────────────────────────────────────────
const PDF_MARGIN = 15                                            // 1.5cm
const PDF_INNER_W = 180                                         // A4 210 − 2×15
const PDF_LABEL_W = 50                                          // 28% of 180
const PDF_VALUE_W = PDF_INNER_W - PDF_LABEL_W                   // 130mm
const PDF_SERIAL_W = 9                                          // ~5% for action serial
const PDF_BLUE: [number, number, number] = [31, 78, 121]        // #1F4E79
const PDF_LABEL_BG: [number, number, number] = [232, 238, 247]  // light blue-grey label
const PDF_ALT_ROW: [number, number, number] = [242, 242, 242]   // #F2F2F2 alt row
const PDF_BORDER: [number, number, number] = [180, 188, 204]    // subtle border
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
const PAGE_MARGIN_TWIPS = 851   // ≈ 1.5 cm (1 cm = 567 twips)

// ── PDF export ───────────────────────────────────────────────────────────────

export async function exportMOMToPDF(mom: GeneratedMOM) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const m = mom.metadata ?? ({} as GeneratedMOM['metadata'])

  let y = PDF_MARGIN

  // ── Meeting Details ───────────────────────────────────────────────────
  y = pdfSectionBar(doc, 'Meeting Details', y)
  const detailRows: [string, string][] = [
    ['Meeting Title', m.title || '–'],
    ['Meeting date and time', joinDatetime(m.date, m.date_time)],
    ['Mode', m.mode || '–'],
    ['Meeting Recording', m.meeting_recording || '–'],
    ['Meeting attendees', formatAttendees(m.attendees ?? [])],
    ['Agenda', mom.agenda_items?.length ? mom.agenda_items.join(', ') : '–'],
    ...(m.facilitator ? [['Facilitator', m.facilitator] as [string, string]] : []),
    ...(m.duration ? [['Duration', m.duration] as [string, string]] : []),
  ]
  pdfLabelValueTable(doc, detailRows, y)

  // ── Executive Summary ─────────────────────────────────────────────────
  if (mom.executive_summary) {
    y = pdfSectionBar(doc, 'Executive Summary', pdfY(doc))
    pdfFullRow(doc, mom.executive_summary, y)
  }

  // ── Points Discussed ──────────────────────────────────────────────────
  if (mom.key_discussions?.length) {
    y = pdfSectionBar(doc, 'Points Discussed', pdfY(doc))
    pdfLabelValueTable(doc, mom.key_discussions.map(d => [
      d.topic,
      d.outcome ? `${d.summary}\nOutcome: ${d.outcome}` : d.summary,
    ] as [string, string]), y)
  }

  // ── Decisions ─────────────────────────────────────────────────────────
  if (mom.decisions?.length) {
    const decisionsText = mom.decisions
      .map(d => `${d.decision} (By: ${d.decided_by}) — ${d.rationale}`)
      .join('\n')
    pdfLabelValueTable(doc, [['Decisions', decisionsText]], pdfY(doc))
  }

  // ── Action Items (grouped) ────────────────────────────────────────────
  const actionGroups = groupActionItems(mom.action_items ?? [])
  for (const [group, items] of Object.entries(actionGroups)) {
    y = pdfSectionBar(doc, `Action Items — ${group}`, pdfY(doc))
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

  // ── Next Steps ────────────────────────────────────────────────────────
  if (mom.next_steps) {
    y = pdfSectionBar(doc, 'Next Steps', pdfY(doc))
    pdfFullRow(doc, mom.next_steps, y)
  }

  // ── Next Meeting ──────────────────────────────────────────────────────
  pdfLabelValueTable(doc, [['Next Meeting', mom.next_meeting || 'Not decided']], pdfY(doc))

  addPdfFooters(doc)
  return saveBinary(sanitizeMOMFileName(mom, 'pdf'), doc.output('arraybuffer'), 'application/pdf')
}

// ── DOCX export ──────────────────────────────────────────────────────────────

export async function exportMOMToDOCX(mom: GeneratedMOM) {
  const m = mom.metadata ?? ({} as GeneratedMOM['metadata'])
  const actionGroups = groupActionItems(mom.action_items ?? [])

  const rows: TableRow[] = []
  let alt = false

  // ── Meeting Details ───────────────────────────────────────────────────
  rows.push(docxSectionHeader('Meeting Details'))
  alt = false
  rows.push(docxDataRow('Meeting Title', m.title || '–', alt)); alt = !alt
  rows.push(docxDataRow('Meeting date and time', joinDatetime(m.date, m.date_time), alt)); alt = !alt
  rows.push(docxDataRow('Mode', m.mode || '–', alt)); alt = !alt
  rows.push(docxDataRow('Meeting Recording', m.meeting_recording || '–', alt)); alt = !alt
  rows.push(docxDataRow('Meeting attendees', formatAttendees(m.attendees ?? []), alt)); alt = !alt
  rows.push(docxDataRow('Agenda', mom.agenda_items?.length ? mom.agenda_items.join(', ') : '–', alt)); alt = !alt
  if (m.facilitator) { rows.push(docxDataRow('Facilitator', m.facilitator, alt)); alt = !alt }
  if (m.duration) { rows.push(docxDataRow('Duration', m.duration, alt)); alt = !alt }
  if (m.meeting_type) { rows.push(docxDataRow('Meeting Type', m.meeting_type, alt)); alt = !alt }

  // ── Executive Summary ─────────────────────────────────────────────────
  if (mom.executive_summary) {
    rows.push(docxSectionHeader('Executive Summary'))
    rows.push(docxFullWidthRow(mom.executive_summary))
  }

  // ── Points Discussed ──────────────────────────────────────────────────
  if (mom.key_discussions?.length) {
    rows.push(docxSectionHeader('Points Discussed'))
    alt = false
    for (const d of mom.key_discussions) {
      rows.push(docxDataRow(d.topic, d.outcome ? `${d.summary}\nOutcome: ${d.outcome}` : d.summary, alt))
      alt = !alt
    }
  }

  // ── Decisions ─────────────────────────────────────────────────────────
  if (mom.decisions?.length) {
    const decisionsText = mom.decisions
      .map(d => `${d.decision} (By: ${d.decided_by}) — ${d.rationale}`)
      .join('\n')
    rows.push(docxDataRow('Decisions', decisionsText, false))
  }

  // ── Action Items ──────────────────────────────────────────────────────
  for (const [group, items] of Object.entries(actionGroups)) {
    rows.push(docxSectionHeader(`Action Items — ${group}`))
    alt = false
    for (const item of items) {
      rows.push(docxActionRow(item, alt))
      alt = !alt
    }
  }

  // ── Risks & Concerns ──────────────────────────────────────────────────
  if (mom.risks_and_concerns?.length) {
    rows.push(docxSectionHeader('Risks & Concerns'))
    alt = false
    for (const r of mom.risks_and_concerns) {
      const details = [r.raised_by && `Raised by: ${r.raised_by}`, r.impact && `Impact: ${r.impact}`].filter(Boolean).join('\n')
      rows.push(docxDataRow(r.risk, details || '–', alt))
      alt = !alt
    }
  }

  // ── Next Steps ────────────────────────────────────────────────────────
  if (mom.next_steps) {
    rows.push(docxSectionHeader('Next Steps'))
    rows.push(docxFullWidthRow(mom.next_steps))
  }

  // ── Next Meeting ──────────────────────────────────────────────────────
  rows.push(docxDataRow('Next Meeting', mom.next_meeting || 'Not decided', false))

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
  return saveBinary(sanitizeMOMFileName(mom, 'docx'), await blob.arrayBuffer(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
}

export async function copyMOMToClipboard(mom: GeneratedMOM) {
  await navigator.clipboard.writeText(formatMOMAsText(mom))
}

export async function copyMOMAsMarkdown(mom: GeneratedMOM) {
  await navigator.clipboard.writeText(formatMOMAsMarkdown(mom))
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

function pdfActionTable(doc: jsPDF, items: MOMActionItem[], y: number) {
  const body = items.map(item => {
    const p = (item.priority || '').toLowerCase()
    const color: [number, number, number] = p === 'high' ? [192, 0, 0] : p === 'low' ? [0, 128, 0] : [180, 110, 0]

    const meta: string[] = []
    if (item.owner) meta.push(`Owner: ${item.owner}`)
    if (item.due_date) meta.push(`Due: ${item.due_date}`)
    meta.push(`Priority: ${item.priority || 'Medium'}`)

    return [
      { content: String(item.serial), styles: { textColor: color, fontStyle: 'bold' as const, halign: 'center' as const } },
      { content: `${item.task || '–'}\n${meta.join('   ')}`, styles: { overflow: 'linebreak' as const } },
    ]
  })

  autoTable(doc, {
    startY: y,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    styles: tableBodyStyle(),
    columnStyles: {
      0: { cellWidth: PDF_SERIAL_W, valign: 'middle', halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: PDF_INNER_W - PDF_SERIAL_W, valign: 'middle' },
    },
    body,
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

function docxActionRow(item: MOMActionItem, alt = false): TableRow {
  const p = (item.priority || '').toLowerCase()
  const priorityColor = p === 'high' ? 'C00000' : p === 'low' ? '006400' : 'B46E00'
  const contentBg = alt ? DOCX_ALT_BG : 'FFFFFF'

  const metaParts: string[] = []
  if (item.owner) metaParts.push(`Owner: ${item.owner}`)
  if (item.due_date) metaParts.push(`Due: ${item.due_date}`)

  return new TableRow({
    children: [
      new TableCell({
        width: { size: 6, type: WidthType.PERCENTAGE },
        shading: { fill: DOCX_LABEL_BG },
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: String(item.serial), bold: true, color: priorityColor, size: 18 })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 94, type: WidthType.PERCENTAGE },
        shading: { fill: contentBg },
        borders: TABLE_BORDERS,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.CENTER,
        children: [
          new Paragraph({
            spacing: { before: 0, after: 40 },
            children: [new TextRun({ text: item.task || '–', bold: true, color: '111111', size: 18 })],
          }),
          new Paragraph({
            spacing: { before: 0, after: 0 },
            children: [
              ...(metaParts.length ? [new TextRun({ text: metaParts.join('   '), color: '555555', size: 16 })] : []),
              ...(metaParts.length ? [new TextRun({ text: '   ', size: 16 })] : []),
              new TextRun({ text: `Priority: ${item.priority || 'Medium'}`, color: priorityColor, bold: true, size: 16 }),
            ],
          }),
        ],
      }),
    ],
  })
}

function splitLines(text: string, size = 18): Paragraph[] {
  return (text || '–').split('\n').map(line => new Paragraph({
    spacing: { before: 0, after: 0 },
    children: [new TextRun({ text: line.trim(), color: '111111', size })],
  }))
}

// ── Shared helpers ────────────────────────────────────────────────────────────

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
