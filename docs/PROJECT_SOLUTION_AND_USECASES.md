# FI MOM (Meeting 360) — Technical White Paper & Solution Architecture

## 1. Executive Summary & Problem Statement

### The Problem We Face
In the modern workplace, teams spend countless hours in virtual meetings across disjointed platforms (Google Meet, Zoom, MS Teams, Webex, Zoho Meeting). The lifecycle of a meeting—from joining via an email invite to extracting actionable insights, writing Minutes of Meeting (MOM), capturing business requirements, and tracking follow-ups—is a highly manual, error-prone, and time-consuming process. 

Key pain points include:
- **Loss of Context:** Crucial decisions and action items are often lost in translation or forgotten.
- **Manual Overhead:** Business Analysts (BAs) and Project Managers (PMs) spend hours transcribing, analyzing gaps, and structuring Functional Specification Documents (FSDs) or Business Requirement Documents (BRDs).
- **Fragmented Identities:** Meeting participants join from different platforms with inconsistent usernames, making speaker attribution (diarization) difficult.
- **Context Limits:** Large meetings generate massive transcripts that overwhelm standard LLM (Large Language Model) context windows, leading to truncated analysis and hallucinated summaries.

### The Solution: FI MOM
FI MOM is a desktop-first, AI-augmented Meeting Assistant. Built natively for Windows using Tauri (Rust) and React, it passively integrates with system audio to transcribe meetings in real-time, autonomously generate high-fidelity MOMs, provide live BA copilot suggestions, and organize historical meetings into visual, searchable threads using Retrieval-Augmented Generation (RAG).

---

## 2. Core Use Cases & Features

### UC1: Automated Multi-Platform Transcription & MOM Generation
- **Detection & Capture**: Automatically detects when a user joins a meeting on 5 major platforms via a companion Chrome Extension. Securely captures system loopback audio and microphone input natively using WASAPI, requiring no virtual audio cables.
- **Live Transcription**: Uses Deepgram Nova-3 over WebSocket for real-time transcription, diarization, and multilingual (Hinglish) support.
- **Autonomous MOM**: Analyzes transcripts to generate structured MOMs containing metadata, key discussions, decisions, and action items.

### UC2: Business Analyst (BA) Copilot & Multi-Stage FSD Pipeline
- **Live Assistant Panel**: During "Requirement Gathering" meetings, a sliding-window AI continuously analyzes the last 60-90 seconds of conversation. It flags requirement gaps, suggests follow-up clarification questions, and auto-captures business requirements mapped with MoSCoW priorities and LLM confidence scores.
- **Multi-Stage FSD Generation**: Bypasses token limits by splitting massive BRD/FSD document compilation into three consecutive LLM pipelines:
  1. *Extraction*: Requirements, scope, and stakeholders.
  2. *Scenarios*: Workflow stages, scenarios, and entities.
  3. *Closing*: Data models, UX principles, and sign-offs.
- **Result**: A complete, highly detailed Law Partners-format specification document exported directly to PDF or DOCX.

### UC3: Email Invite Scraper & Unified Schedule Dashboard
- **Webmail Scraper**: Silently scrapes Gmail and Zoho Mail to detect upcoming meeting invites.
- **Smart Deduplication**: Merges and deduplicates invites dynamically, checking for cancellations.
- **Upcoming Schedule UI**: Aggregates all invites into a single premium dashboard with countdown timers. A single "Join & Record" click launches the meeting and pre-fills the recording setup modal with all attendee details.

### UC4: Multi-Modal Speaker Resolution & Voice Biometrics
- **Identity Resolution**: Combines multiple data sources to identify "who is speaking":
  - **DOM Scraping**: Extension scrapes active-speaker UI indicators from meeting web apps.
  - **Voice Biometrics**: Runs a local lightweight ECAPA-TDNN ONNX model to extract 80-dimensional Mel filterbank features from the microphone, matching them against enrolled voice prints.
  - **Semantic AI Repair**: Gemini AI semantically analyzes self-introductions in the transcript (e.g., "Hi, this is John") to auto-assign speaker names.

### UC5: Interactive Meeting Threads & Local RAG Chat
- **Visual Mindmap**: Organizes historical meetings into a draggable, auto-layout node canvas.
- **Thread-wide RAG**: Users can query an AI assistant across multiple linked meetings. The system tokenizes the query, scores overlapping transcript chunks, and pulls the most relevant historical segments to answer questions accurately without blowing up token limits.

---

## 3. Technical Architecture

FI MOM is built on a highly optimized, cross-language stack prioritizing local execution, performance, and security.

### Frontend Layer (React 19 + TypeScript + Vite)
- **UI/UX**: Premium SaaS design utilizing Tailwind CSS v4, Framer Motion for layout transitions, and Radix UI primitives.
- **State Management**: Zustand stores with local persistence (localStorage) for settings, tasks, scheduled meetings, and thread management.
- **Data Sync**: Supabase integration for optional cloud backup of generated MOMs and meeting records.

### Backend Layer (Tauri + Rust)
- **Audio Processing (`cpal` & WASAPI)**: Captures 16-bit interleaved stereo, separating the microphone (Channel 0) and system loopback (Channel 1) for distinct processing.
- **Local HTTP Server (`axum`)**: Runs a lightweight server on port 7734 to act as a bridge for the Chrome Extension, handling payloads for AI chat, scheduled meetings, and active speaker telemetry.
- **Process Polling**: Low-level Win32 API interactions for native desktop app meeting detection.

### Browser Extension Layer (Manifest V3)
- **Scrapers**: Highly resilient DOM scrapers tailored for Google Meet, Zoom, MS Teams, Webex, and Zoho Meeting.
- **Injection**: Injects a Shadow-DOM floating AI Chat and Quick Notes widget directly into the browser meeting window.

### AI & Pipeline Layer
- **Hybrid LLM Routing**: Unified client supporting Google Gemini and Groq inference endpoints.
- **Robust Parsers**: Implements state-machine-based JSON repair to seamlessly recover from LLM truncation, unclosed brackets, and trailing commas.
- **Pre-LLM Optimization**: Cleans raw transcripts (filler word stripping, trigram-based deduplication, same-speaker merging) to maximize context density.

---

## 4. Key Engineering Challenges Solved

1. **Challenge:** *LLM Context Limits on Massive Transcripts.*
   - **Solution:** Implemented semantic RAG chunking to surface only relevant data during Q&A, and designed the 3-stage pipeline for document generation to avoid context exhaustion.

2. **Challenge:** *Brittle JSON outputs from LLMs breaking the app.*
   - **Solution:** Deployed a custom streaming JSON state-machine repair algorithm that automatically closes arrays/objects and sanitizes syntax on-the-fly, resulting in a 0% crash rate on LLM responses.

3. **Challenge:** *Noisy audio and cross-talk.*
   - **Solution:** Achieved multi-channel isolation in Rust. Applied background Web Worker processing for ONNX biometric inference to keep the main thread unblocked.

4. **Challenge:** *Meeting platform UI changes breaking scrapers.*
   - **Solution:** Built multi-layered fallback scrapers (e.g., checking standard UI classes, ARIA labels, and raw text nodes). Combined this with semantic AI repair as a safety net to deduce context even if the scraper fails.

---

## 5. Conclusion

FI MOM transforms passive meeting recording into an active, intelligent workflow engine. By combining local Rust-level audio capture, resilient browser DOM scraping, and advanced multi-stage LLM pipelines, it solves the fundamental problems of context loss and manual documentation overhead in the enterprise environment.
