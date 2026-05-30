import fs from 'fs';
import path from 'path';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from 'docx';

const doc = new Document({
  sections: [
    {
      properties: {},
      children: [
        // Title Block
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 200, after: 100 },
          children: [
            new TextRun({
              text: "Meeting 360 - 10-Minute Video Walkthrough Script",
              bold: true,
              size: 32,
              color: "1F4E79"
            })
          ]
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 400 },
          children: [
            new TextRun({
              text: "A structured narration and visual production guide for showcasing the B2B MOM AI Generator",
              italics: true,
              size: 20,
              color: "555555"
            })
          ]
        }),

        // Production Notes
        new Paragraph({
          text: "Production Notes & Tone Guidelines",
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 100 }
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "• Tone: ", bold: true, color: "1F4E79", size: 22 }),
            new TextRun({ text: "Professional, confident, premium, and energetic. Speak clearly with natural pauses.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "• Pace: ", bold: true, color: "1F4E79", size: 22 }),
            new TextRun({ text: "Moderate (~130 words per minute). Allow the UI animations and page transitions to breathe.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 200 },
          children: [
            new TextRun({ text: "• Target Length: ", bold: true, color: "1F4E79", size: 22 }),
            new TextRun({ text: "10 Minutes (approx. 1300 words total).", size: 22 })
          ]
        }),

        // Act 1
        new Paragraph({
          text: "Act 1: Intro & AI Copilot Overview (0:00 - 1:30)",
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 100 }
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Open the Meeting 360 Dashboard. Cursor hovers over the active schedules. Click the AI Copilot widget on the right sidebar. Expand it with a sleek slide-in transition. Hover over the audio connection indicator.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 150 },
          children: [
            new TextRun({ text: "Narrator (0:00 - 0:45): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"Welcome to the official walkthrough of Meeting 360—the state-of-the-art AI-powered MOM and meeting controller engineered for B2B enterprises. In high-stakes client meetings, minutes are not just summaries; they are the legal and operational source of truth. Meeting 360 turns chaotic transcripts into structured, highly accurate, client-ready reports within minutes.\"", size: 22, italics: true })
          ]
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Type into the Copilot chat: 'Show my schedule for today'. Watch the clean, tabular markdown response render instantly. Click the Voice button to show voice capabilities.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 200 },
          children: [
            new TextRun({ text: "Narrator (0:45 - 1:30): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"Our journey begins with our AI Copilot. It operates in the background, listening to real-time voice inputs or typed commands. Let's ask it to retrieve today's schedule. Instantly, it returns a parsed list of upcoming calendar items—complete with platform types, timelines, and organizer cards. Notice how the Copilot delivers raw, useful facts without conversational fluff. It is optimized to help you perform quick system navigation, query databases, or resolve settings hands-free.\"", size: 22, italics: true })
          ]
        }),

        // Act 2
        new Paragraph({
          text: "Act 2: Transcript Upload & AI Speaker Resolution (1:30 - 4:00)",
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 100 }
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Navigate to the 'Generate MOM' workspace tab. Click the upload field. Select a raw transcript file containing standard Hinglish mixed speech and default speaker labels (like 'Speaker 1' or 'Speaker 2'). Show the transcript text loading into the high-density scrollable area.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 150 },
          children: [
            new TextRun({ text: "Narrator (1:30 - 2:45): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"Next, let's walk through the core MOM generation pipeline. We go to our generator tab and upload a raw audio transcript. In everyday business meetings, people speak dynamically—often mixing languages, interrupting, or using casual Hinglish. Transcripts also suffer from unmapped speaker tags. Here, our raw transcript lists dialogues from 'Speaker 1' and 'Speaker 2'. Meeting 360 resolves these issues. Look at our high-density reading view. Every block is perfectly readable, but we need to assign names to the speakers before generating the document.\"", size: 22, italics: true })
          ]
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Click the premium 'Resolve Speakers' button. A clean glassmorphism spinner sweeps across the screen. Within 2 seconds, show the transcript updating automatically. 'Speaker 1' becomes 'Sanket Pilane' (Project Director) and 'Speaker 2' is mapped to 'Aarti Sharma' (Tech Lead), highlighted with neat tags.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 200 },
          children: [
            new TextRun({ text: "Narrator (2:45 - 4:00): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"We click 'Resolve Speakers with AI'. Meeting 360's speaker-mapping model evaluates dialogue context, names, and team roles, automatically resolving generic tags to real team members from our active database. 'Speaker 1' is now Sanket, and 'Speaker 2' is Aarti. With speakers aligned, we proceed to generate the MOM. Let's see what happens next. Instead of rushing to build an incomplete draft, the system triggers our advanced Gap Detection layer.\"", size: 22, italics: true })
          ]
        }),

        // Act 3
        new Paragraph({
          text: "Act 3: Conversational Context Gap Chat (4:00 - 7:00)",
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 100 }
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Transition smoothly to Step 2: 'Add Context'. The AI Gap Chat opens. Show the greeting message and active questions list on the left. The chat starts asking questions regarding missing elements.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 150 },
          children: [
            new TextRun({ text: "Narrator (4:00 - 5:15): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"Traditional AI generators frequently produce summaries with placeholders or hallucinate missing information like due dates or facilitators. Meeting 360 fixes this at the source with an interactive Gap Chatbot. When you click generate, a background analysis is run to identify critical missing points. However, the system is intelligent: it first runs automatic lookup queries across the transcript. If it discovers that a value was mentioned implicitly, it auto-fills it without asking you. For genuine gaps, it prompts us with direct, conversational questions.\"", size: 22, italics: true })
          ]
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Show the quick-reply option chips below a question about the meeting's platform mode. Click the 'Microsoft Teams' chip. The bot processes it and moves to the next gap. Type a response in Hinglish: 'Next sync schedule is next Monday, June 1st 11 AM' for the next meeting gap. Show the bot parsing it successfully.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 200 },
          children: [
            new TextRun({ text: "Narrator (5:15 - 7:00): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"Here, the system noticed that the next sync date and meeting medium were not formally established. The bot offers direct quick-reply pills. I can click 'Microsoft Teams' or type a response. Even if I reply in conversational Hinglish, saying 'Next sync schedule is next Monday, June 1st 11 AM', the AI parses the exact date and schedules it. Meanwhile, look closely: a background pre-generation engine is drafting the MOM concurrently. The moment we complete the final clarification, our draft is fully updated and ready for review. Let's proceed to Step 3.\"", size: 22, italics: true })
          ]
        }),

        // Act 4
        new Paragraph({
          text: "Act 4: Premium Preview & Document Enrichment (7:00 - 9:00)",
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 100 }
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Transition to Step 3: 'Preview & Export'. Highlight the beautifully redesigned document: the clean top stepper with a glowing gradient indicator, the alternating definition list table with round colored initial badges and violet/teal Host/Participant role tags.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 150 },
          children: [
            new TextRun({ text: "Narrator (7:00 - 8:00): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"Step 3 is where the premium design system truly shines. This is not a simple plain text dump; it is structured, dynamic, and styled like a high-end corporate briefing report. Notice our redesigned metadata table at the top. Attendees are presented with HSL-colored avatar initials badges, accompanied by bold role chips—violet for the Host and teal for Participants. The overall layout is clean, high-density, and fully readable.\"", size: 22, italics: true })
          ]
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Hover over the Executive Summary wash card. Highlight the 'AI Generated' shimmer badge. Click the edit pencil icon; the block transforms into an elegant textbox with a live word counter showing '64/120 words'. Click save. Hover over the Key Discussions cards with left-accent borders and outcome pills. Scroll down, showing the custom violet scrollbar appearing only on mouse hover.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 200 },
          children: [
            new TextRun({ text: "Narrator (8:00 - 9:00): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"Our Executive Summary block features a beautiful violet gradient wash, capped with a glowing, pulse-animated 'AI Generated' badge. If you need to make rapid copy edits, click the edit icon. The card becomes an inline text editor with a live word count. Scroll down. Notice the ultra-smooth custom scrollbar that only appears on hover to preserve layout space. The Key Discussion topics feature a strong left-accent border with sharp, bold outcome pills. We've also added enrichment modules: if you forgot a requirement or action item, you can click '+ Add Requirement' to manually inject details directly into the structured list before exporting.\"", size: 22, italics: true })
          ]
        }),

        // Act 5
        new Paragraph({
          text: "Act 5: Premium PDF Export & Outro (9:00 - 10:00)",
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 100 }
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Click the 'Export PDF' button. Show the visual sequence: a smooth shimmer sweep across the button, a clean loading spinner, and finally a green checkmark success tick. The system downloads the PDF. Open the generated PDF on the screen.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 150 },
          children: [
            new TextRun({ text: "Narrator (9:00 - 9:45): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"With our MOM polished and enriched, it is time to export. I click 'Export PDF'. Watch the premium button animation sequence: a sleek shimmer sweep, a high-quality loading spinner, and the final teal checkmark. Let's open our generated PDF. It is perfectly structured for printing: a compact Title Block with aligned metadata values, left-aligned bold section headers with neat underline dividers, a structured decisions section, and a single-line footer indicating the next scheduled meeting.\"", size: 22, italics: true })
          ]
        }),
        new Paragraph({
          spacing: { after: 100 },
          children: [
            new TextRun({ text: "Visual Action: ", bold: true, color: "E67E22", size: 22 }),
            new TextRun({ text: "Show the final outro screen with a logo and contact info. Fade out.", size: 22 })
          ]
        }),
        new Paragraph({
          spacing: { after: 200 },
          children: [
            new TextRun({ text: "Narrator (9:45 - 10:00): ", bold: true, color: "2C3E50", size: 22 }),
            new TextRun({ text: "\"Meeting 360 bridges the gap between chaotic real-time conversations and highly structured, beautiful corporate records. It is intelligent, premium, and designed to save you hours of administrative work. Thank you for watching this demonstration!\"", size: 22, italics: true })
          ]
        })
      ]
    }
  ]
});

Packer.toBuffer(doc).then((buffer) => {
  const outputPath = path.join("D:\\Playground\\Games\\FI mom\\mom-ai", "walkthrough_script.docx");
  fs.writeFileSync(outputPath, buffer);
  console.log(`Walkthrough script saved successfully to: ${outputPath}`);
});
