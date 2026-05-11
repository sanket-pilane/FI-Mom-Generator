'use strict';

const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  AlignmentType,
  WidthType,
  BorderStyle,
  PageOrientation,
  TableLayoutType,
  VerticalAlign,
  ExternalHyperlink,
  ShadingType,
  UnderlineType,
} = require('docx');
const PDFDocument = require('pdfkit');

// A4 landscape: 16838 × 11906 DXA (1 inch = 1440 DXA)
// Margins 720 DXA (0.5") each side → usable width = 15398 DXA
const TABLE_WIDTH_DXA = 15398;
const LABEL_COL = Math.round(TABLE_WIDTH_DXA * 0.22); // 3388
const VALUE_COL = TABLE_WIDTH_DXA - LABEL_COL;         // 12010

const BLUE   = '0B5D99';
const BLACK  = '111111';
const WHITE  = 'FFFFFF';
const BORDER = '555555';
const LINK   = '0563C1';
const LIGHT_GREY = 'F2F2F2';

const PRIORITY_COLOR = { High: 'CC0000', Medium: 'B45309', Low: '166534' };

function safeStr(value, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback;
  return String(value);
}

function normaliseMom(mom = {}) {
  const meta = mom.metadata ?? mom.meeting_metadata ?? {};
  return {
    meta,
    attendees:    meta.attendees ?? [],
    discussions:  mom.key_discussions ?? [],
    decisions:    mom.decisions ?? [],
    actions:      mom.action_items ?? [],
    agenda:       mom.agenda_items ?? [],
    title:        safeStr(meta.title, 'Minutes of Meeting'),
    dateTime:     safeStr(meta.date_time ?? meta.datetime ?? meta.date, '-'),
    mode:         safeStr(meta.mode ?? meta.location ?? meta.venue, '-'),
    recording:    safeStr(meta.meeting_recording ?? meta.recording_url ?? meta.recording, '-'),
    executive_summary: safeStr(mom.executive_summary, ''),
    next_steps:   safeStr(mom.next_steps, ''),
    next_meeting: safeStr(mom.next_meeting, ''),
  };
}

function attendeeText(attendees) {
  if (!attendees.length) return '-';
  return attendees
    .map(a => `${safeStr(a.name)}${a.role ? ` (${a.role})` : ''}`)
    .join('\n');
}

function agendaText(agenda) {
  if (!agenda.length) return '-';
  return agenda.map((item, i) => `${i + 1}. ${item}`).join('\n');
}

function discussionRows(mom) {
  const rows = [];

  for (const item of mom.discussions) {
    rows.push({
      label: item.topic ?? 'Discussion',
      value: [
        item.summary ?? item.discussion ?? '',
        item.outcome ? `Outcome: ${item.outcome}` : '',
      ].filter(Boolean).join('\n'),
    });
  }

  if (mom.decisions.length) {
    rows.push({
      label: 'Decisions',
      value: mom.decisions
        .map(d =>
          `${d.decision}${d.decided_by ? ` (By: ${d.decided_by})` : ''}${d.rationale ? ` — ${d.rationale}` : ''}`,
        )
        .join('\n'),
    });
  }

  if (mom.next_steps) {
    rows.push({ label: 'Next Steps', value: mom.next_steps });
  }

  if (!rows.length && mom.executive_summary) {
    rows.push({ label: 'Summary', value: mom.executive_summary });
  }

  if (!rows.length) {
    rows.push({ label: 'Discussion Summary', value: '-' });
  }

  return rows;
}

function actionGroups(actions) {
  if (!actions.length) return { Team: [] };
  return actions.reduce((acc, action) => {
    const group = action.group ?? action.team ?? action.organization ?? action.owner ?? 'Team';
    (acc[group] = acc[group] ?? []).push(action);
    return acc;
  }, {});
}

// ── DOCX helpers ─────────────────────────────────────────────────────────────

const DOCX_BORDER = {
  top:    { style: BorderStyle.SINGLE, size: 6, color: BORDER },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDER },
  left:   { style: BorderStyle.SINGLE, size: 6, color: BORDER },
  right:  { style: BorderStyle.SINGLE, size: 6, color: BORDER },
};

function para(text, opts = {}) {
  return new Paragraph({
    alignment: opts.align,
    spacing: { before: 0, after: 40 },
    children: [
      new TextRun({
        text: safeStr(text),
        bold:  Boolean(opts.bold),
        color: opts.color ?? BLACK,
        size:  opts.size ?? 20,
      }),
    ],
  });
}

function textParagraphs(text, opts = {}) {
  const lines = safeStr(text).split('\n');
  return lines.map((line, i) =>
    new Paragraph({
      alignment: opts.align,
      spacing: { before: 0, after: i < lines.length - 1 ? 60 : 0 },
      children: [
        new TextRun({
          text:  line,
          bold:  Boolean(opts.bold),
          color: opts.color ?? BLACK,
          size:  opts.size ?? 20,
        }),
      ],
    }),
  );
}

function docxCell(text, opts = {}) {
  const children = opts.children ?? textParagraphs(text, {
    bold:  opts.bold,
    color: opts.color,
    size:  opts.size,
    align: opts.align,
  });

  return new TableCell({
    columnSpan:    opts.columnSpan,
    borders:       DOCX_BORDER,
    shading:       opts.fill
      ? { type: ShadingType.CLEAR, fill: opts.fill, color: 'auto' }
      : { type: ShadingType.CLEAR, fill: LIGHT_GREY, color: 'auto' },
    verticalAlign: VerticalAlign.CENTER,
    margins:       { top: 100, bottom: 100, left: 120, right: 120 },
    width:         opts.width ? { size: opts.width, type: WidthType.DXA } : undefined,
    children,
  });
}

function docxValueCell(text, opts = {}) {
  return new TableCell({
    borders:       DOCX_BORDER,
    shading:       { type: ShadingType.CLEAR, fill: WHITE, color: 'auto' },
    verticalAlign: VerticalAlign.TOP,
    margins:       { top: 100, bottom: 100, left: 120, right: 120 },
    width:         { size: VALUE_COL, type: WidthType.DXA },
    children:      opts.children ?? textParagraphs(text, { color: opts.color }),
  });
}

function docxLinkCell(url) {
  const text = safeStr(url);
  if (text === '-' || !/^https?:\/\//i.test(text)) return docxValueCell(text);

  return new TableCell({
    borders:       DOCX_BORDER,
    shading:       { type: ShadingType.CLEAR, fill: WHITE, color: 'auto' },
    verticalAlign: VerticalAlign.CENTER,
    margins:       { top: 100, bottom: 100, left: 120, right: 120 },
    width:         { size: VALUE_COL, type: WidthType.DXA },
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [
          new ExternalHyperlink({
            link: text,
            children: [
              new TextRun({
                text,
                color:     LINK,
                underline: { type: UnderlineType.SINGLE },
                size:      20,
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function sectionRow(title) {
  return new TableRow({
    tableHeader: true,
    children: [
      new TableCell({
        columnSpan:    2,
        borders:       DOCX_BORDER,
        shading:       { type: ShadingType.CLEAR, fill: BLUE, color: 'auto' },
        verticalAlign: VerticalAlign.CENTER,
        margins:       { top: 120, bottom: 120, left: 120, right: 120 },
        width:         { size: TABLE_WIDTH_DXA, type: WidthType.DXA },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing:   { before: 0, after: 0 },
            children: [
              new TextRun({ text: title, bold: true, color: WHITE, size: 24 }),
            ],
          }),
        ],
      }),
    ],
  });
}

function detailRow(label, value, opts = {}) {
  return new TableRow({
    children: [
      docxCell(label, { bold: true, width: LABEL_COL, fill: LIGHT_GREY }),
      opts.link ? docxLinkCell(value) : docxValueCell(value),
    ],
  });
}

function actionRow(index, action) {
  const priorityColor = PRIORITY_COLOR[action.priority] ?? BLACK;
  const lines = [
    action.task ? [new TextRun({ text: safeStr(action.task), size: 20, color: BLACK })] : null,
    action.owner ? [new TextRun({ text: `Owner: ${action.owner}`, size: 18, color: '555555' })] : null,
    action.due_date ? [new TextRun({ text: `Due: ${action.due_date}`, size: 18, color: '555555' })] : null,
    action.priority
      ? [new TextRun({ text: `Priority: ${action.priority}`, size: 18, bold: true, color: priorityColor })]
      : null,
  ].filter(Boolean);

  return new TableRow({
    children: [
      docxCell(String(index), { width: LABEL_COL, align: AlignmentType.CENTER, fill: LIGHT_GREY }),
      new TableCell({
        borders:       DOCX_BORDER,
        shading:       { type: ShadingType.CLEAR, fill: WHITE, color: 'auto' },
        verticalAlign: VerticalAlign.TOP,
        margins:       { top: 100, bottom: 100, left: 120, right: 120 },
        width:         { size: VALUE_COL, type: WidthType.DXA },
        children:      lines.map(runs =>
          new Paragraph({ spacing: { before: 0, after: 40 }, children: runs }),
        ),
      }),
    ],
  });
}

async function exportToDocx(momDocument) {
  const mom = normaliseMom(momDocument);

  const rows = [
    sectionRow('Meeting Details'),
    detailRow('Meeting Title',          mom.title),
    detailRow('Meeting Date & Time',    mom.dateTime),
    detailRow('Mode',                   mom.mode),
    detailRow('Meeting Recording',      mom.recording, { link: true }),
    detailRow('Attendees',              attendeeText(mom.attendees)),
    detailRow('Agenda',                 agendaText(mom.agenda)),
    sectionRow('Points Discussed'),
    ...discussionRows(mom).map(row => detailRow(row.label, row.value)),
  ];

  if (mom.next_meeting) {
    rows.push(detailRow('Next Meeting', mom.next_meeting));
  }

  for (const [group, items] of Object.entries(actionGroups(mom.actions))) {
    rows.push(sectionRow(`Action Items — ${group}`));
    if (!items.length) {
      rows.push(detailRow('—', 'No action items recorded.'));
    } else {
      items.forEach((item, i) => rows.push(actionRow(i + 1, item)));
    }
  }

  const table = new Table({
    width:        { size: TABLE_WIDTH_DXA, type: WidthType.DXA },
    columnWidths: [LABEL_COL, VALUE_COL], // required for Google Docs column width respect
    layout:       TableLayoutType.FIXED,
    rows,
  });

  const titlePara = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing:   { before: 0, after: 240 },
    children: [
      new TextRun({ text: mom.title, bold: true, size: 32, color: BLUE }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size:   { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children: [titlePara, table],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

// ── PDF helpers ───────────────────────────────────────────────────────────────

const PDF_PRIORITY_COLOR = { High: '#CC0000', Medium: '#B45309', Low: '#166534' };

function fitText(doc, text, width, font = 'Times-Roman', size = 10) {
  return doc.font(font).fontSize(size).heightOfString(safeStr(text), { width, lineGap: 2 });
}

function ensurePdfSpace(doc, needed) {
  if (doc.y + needed <= doc.page.height - doc.page.margins.bottom) return;
  doc.addPage();
}

function drawPdfCell(doc, x, y, w, h, text, opts = {}) {
  doc.rect(x, y, w, h).fillAndStroke(opts.fill ?? '#FFFFFF', '#555555');
  doc
    .fillColor(opts.color ?? '#111111')
    .font(opts.bold ? 'Times-Bold' : 'Times-Roman')
    .fontSize(opts.size ?? 10)
    .text(safeStr(text), x + 5, y + 5, {
      width:     w - 10,
      align:     opts.align ?? 'left',
      lineGap:   2,
      underline: Boolean(opts.underline),
    });
}

function pdfSectionHeader(doc, title, left, width) {
  ensurePdfSpace(doc, 26);
  const y = doc.y;
  doc.rect(left, y, width, 22).fillAndStroke(`#${BLUE}`, '#555555');
  doc.fillColor('#FFFFFF').font('Times-Bold').fontSize(11)
    .text(title, left + 5, y + 5, { width: width - 10, align: 'center', lineGap: 2 });
  doc.y = y + 22;
}

function pdfRow(doc, left, labelW, valueW, label, value, opts = {}) {
  const labelH = fitText(doc, label, labelW - 10, 'Times-Bold');
  const valueH = fitText(doc, value, valueW - 10);
  const rowH   = Math.max(22, labelH + 10, valueH + 10);
  ensurePdfSpace(doc, rowH);
  const y = doc.y;

  // label cell — light grey bg
  doc.rect(left, y, labelW, rowH).fillAndStroke('#F2F2F2', '#555555');
  doc.fillColor('#111111').font('Times-Bold').fontSize(10)
    .text(label, left + 5, y + 5, { width: labelW - 10, align: 'left', lineGap: 2 });

  // value cell
  doc.rect(left + labelW, y, valueW, rowH).fillAndStroke('#FFFFFF', '#555555');
  doc.fillColor(opts.link ? '#0563C1' : '#111111')
    .font('Times-Roman').fontSize(10)
    .text(value, left + labelW + 5, y + 5, {
      width:     valueW - 10,
      align:     'left',
      lineGap:   2,
      underline: Boolean(opts.link),
    });

  if (opts.link && /^https?:\/\//i.test(value)) {
    doc.link(left + labelW + 5, y + 5, valueW - 10, rowH - 8, value);
  }

  doc.y = y + rowH;
}

function pdfActionRow(doc, left, labelW, valueW, index, action) {
  const priorityColor = PDF_PRIORITY_COLOR[action.priority] ?? '#111111';

  const lines = [
    safeStr(action.task),
    action.owner     ? `Owner: ${action.owner}`        : '',
    action.due_date  ? `Due: ${action.due_date}`        : '',
    action.priority  ? `Priority: ${action.priority}`   : '',
  ].filter(Boolean);

  const valueText = lines.join('\n');
  const labelH    = fitText(doc, String(index), labelW - 10);
  const valueH    = fitText(doc, valueText, valueW - 10);
  const rowH      = Math.max(22, labelH + 10, valueH + 10);
  ensurePdfSpace(doc, rowH);
  const y = doc.y;

  // index cell
  doc.rect(left, y, labelW, rowH).fillAndStroke('#F2F2F2', '#555555');
  doc.fillColor('#111111').font('Times-Roman').fontSize(10)
    .text(String(index), left + 5, y + 5, { width: labelW - 10, align: 'center', lineGap: 2 });

  // value cell — draw task, owner, due, then priority in color
  doc.rect(left + labelW, y, valueW, rowH).fillAndStroke('#FFFFFF', '#555555');
  let textY = y + 5;
  const taskLines = lines.slice(0, -1); // all except priority
  if (taskLines.length) {
    doc.fillColor('#111111').font('Times-Roman').fontSize(10)
      .text(taskLines.join('\n'), left + labelW + 5, textY, {
        width: valueW - 10, align: 'left', lineGap: 2,
      });
    textY = doc.y;
  }
  if (action.priority) {
    doc.fillColor(priorityColor).font('Times-Bold').fontSize(10)
      .text(`Priority: ${action.priority}`, left + labelW + 5, textY, {
        width: valueW - 10, align: 'left', lineGap: 2,
      });
  }

  doc.y = y + rowH;
}

async function exportToPdf(momDocument) {
  return new Promise((resolve, reject) => {
    const mom = normaliseMom(momDocument);
    const doc = new PDFDocument({
      size:        'A4',
      layout:      'landscape',
      margins:     { top: 36, right: 36, bottom: 36, left: 36 },
      bufferPages: true,
    });

    const chunks = [];
    doc.on('data',  chunk => chunks.push(chunk));
    doc.on('end',   ()    => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left      = doc.page.margins.left;
    const pageW     = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const labelW    = Math.round(pageW * 0.22);
    const valueW    = pageW - labelW;

    // Title header
    doc.font('Times-Bold').fontSize(16).fillColor(`#${BLUE}`)
      .text(mom.title, left, doc.y, { width: pageW, align: 'center', lineGap: 2 });
    doc.moveDown(0.5);

    pdfSectionHeader(doc, 'Meeting Details', left, pageW);
    pdfRow(doc, left, labelW, valueW, 'Meeting Title',       mom.title);
    pdfRow(doc, left, labelW, valueW, 'Meeting Date & Time', mom.dateTime);
    pdfRow(doc, left, labelW, valueW, 'Mode',                mom.mode);
    pdfRow(doc, left, labelW, valueW, 'Meeting Recording',   mom.recording, {
      link: /^https?:\/\//i.test(mom.recording),
    });
    pdfRow(doc, left, labelW, valueW, 'Attendees',           attendeeText(mom.attendees));
    pdfRow(doc, left, labelW, valueW, 'Agenda',              agendaText(mom.agenda));

    pdfSectionHeader(doc, 'Points Discussed', left, pageW);
    for (const row of discussionRows(mom)) {
      pdfRow(doc, left, labelW, valueW, row.label, row.value);
    }

    if (mom.next_meeting) {
      pdfRow(doc, left, labelW, valueW, 'Next Meeting', mom.next_meeting);
    }

    for (const [group, items] of Object.entries(actionGroups(mom.actions))) {
      pdfSectionHeader(doc, `Action Items — ${group}`, left, pageW);
      if (!items.length) {
        pdfRow(doc, left, labelW, valueW, '—', 'No action items recorded.');
      } else {
        items.forEach((item, i) =>
          pdfActionRow(doc, left, labelW, valueW, i + 1, item),
        );
      }
    }

    // Page footers
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.font('Times-Roman').fontSize(8).fillColor('#888888')
        .text(
          `Generated by FI MOM  |  Page ${i + 1} of ${range.count}`,
          left,
          doc.page.height - doc.page.margins.bottom - 12,
          { width: pageW, align: 'center' },
        );
    }

    doc.end();
  });
}

module.exports = { exportToDocx, exportToPdf };
