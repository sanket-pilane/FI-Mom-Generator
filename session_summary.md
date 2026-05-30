# FI MOM — Session Summary & Context Handoff

Welcome to the next session! This document contains the current state of the codebase, recent architecture upgrades, resolved issues, and immediate next steps.

---

## 1. Project Context & Stack
**FI MOM Generator** is a premium, real-time meeting assistant desktop app.
- **Frontend/Shell**: React 19 + TypeScript + Vite 7 + Tauri v2 (targeting Windows).
- **Styling**: Vanilla CSS with Tailwind CSS, custom mesh gradients, and rich theme modes (`light`, `dark`, `purple`, `meeting360`).
- **AI Integrations**:
  - **Google GenAI SDK v2** for Gemini.
  - **Groq API** (Llama-3) as a hybrid alternative.
  - **Deepgram Nova-3** for live speech-to-text diarized transcription.
  - **Local ONNX Voice Fingerprinting** (ECAPA-TDNN) for speaker enrollment.
- **Key Modules**:
  - **Home (Upcoming/Scheduler & Recording)**: Captures meetings from loopback mixer.
  - **History (Completed Logs)**: Displays documents, custom transcripts, and Notes.
  - **Generated MOMs**: Styled tables and document action triggers.
  - **Meeting Threads Board**: Dynamic, node-based interactive mindmap.
  - **Task Board**: Task list with meeting filters and deduplication.
  - **BA Mode**: Interactive questions, requirements gap checking, and multi-stage Functional Specification Document (FSD) generation.

---

## 2. Recent Enhancements & Architecture Updates

### ⚡ Chat UI Streaming & Command Delimiters
We migrated the AI Copilot chat logic away from blocking JSON outputs to real-time text streaming.
- **Files**: [copilotAi.ts](file:///D:/Playground/Games/FI%20mom/mom-ai/src/utils/copilotAi.ts) & [AICopilotWidget.tsx](file:///D:/Playground/Games/FI%20mom/mom-ai/src/components/AICopilotWidget.tsx).
- **Mechanism**: The model streams markdown text and embeds executable command blocks or follow-up questions using delimiters:
  - `<<<COMMAND>>>{"action": "...", "params": {...}}<<<END>>>`
  - `<<<FOLLOWUP>>>[Follow-up prompt]<<<END>>>` (for multi-step workflows).
- **Parser**: Re-engineered with regex/buffer scanning to parse, execute, and display streaming feedback with zero-lag UI rendering.

### 🎙️ Gemini Live Connection Payload Fix
- **Problem**: The Gemini Live audio WebSocket (`ai.live.connect`) failed with a `400 Bad Request` or crashed when configuring the system instruction.
- **Fix**: The GenAI SDK strictly expects `systemInstruction` inside the configuration object to be formatted as a structured `Content` object rather than a string:
  ```typescript
  systemInstruction: { parts: [{ text: buildCopilotLiveSystemInstruction(context) }] }
  ```
- **File**: [AICopilotWidget.tsx](file:///D:/Playground/Games/FI%20mom/mom-ai/src/components/AICopilotWidget.tsx) (line ~793).

### 📋 Task Board Upgrades & Deduplication
We upgraded the Task tracking component to show meeting titles, filter lists, and prevent duplicate tasks.
- **Files**: [TasksPage.tsx](file:///D:/Playground/Games/FI%20mom/mom-ai/src/pages/TasksPage.tsx) & [taskStore.ts](file:///D:/Playground/Games/FI%20mom/mom-ai/src/store/taskStore.ts).
- **Details**:
  - Added a back navigation button (`ChevronLeft`) returning to the previous screen.
  - Rendered a meeting title label on each task card by matching task meeting IDs against history & scheduled stores.
  - Added a dropdown select component to filter tasks by meeting title.
  - Implemented strict deduplication checks during `addTask` inside the Zustand `taskStore`:
    ```typescript
    const exists = state.tasks.some(t => t.meetingId === task.meetingId && t.title.trim().toLowerCase() === task.title.trim().toLowerCase());
    ```

### 🧭 Navigation Bug Fix
- **Problem**: Navigating from a meeting history detail view back to the home page or another tab, and then clicking back to history, kept showing the stale detail view instead of the list.
- **Fix**: Destructured and cleared `selectedHistoryMeetingId` upon nav button clicks in the primary sidebar layout.
- **File**: [App.tsx](file:///D:/Playground/Games/FI%20mom/mom-ai/src/App.tsx) (line ~807).

---

## 3. Current Compilation Status
A TypeScript type verification was performed. The command:
```bash
npx tsc --noEmit
```
completes successfully with **zero compilation or type errors**. The codebase is in a stable, fully compiling state.

---

## 4. Suggested Next Steps
1. **Verify Live Voice Assistant**: Ensure that Gemini Live audio inputs and connection handshake are functioning correctly on hardware.
2. **Review Task Filter UI**: Inspect the look-and-feel of the new Tasks filter dropdown to ensure it perfectly matches the Meeting360 navy/purple themes.
3. **MOM Quality Gate**: Implement transcript validation scoring (to avoid generating MOMs on empty/corrupt transcripts).
