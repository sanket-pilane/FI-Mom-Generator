// FI MOM — Floating AI Chat + Notes widget
// Shadow DOM isolated. Bottom-right of meeting page. Two tabs: Chat | Notes.
window.FiMom = window.FiMom || {};

(function () {
  if (window.FiMom.aiChatWidget?.injected) return;
  window.FiMom.aiChatWidget = { injected: false, host: null };

  const STORAGE_KEY = 'fi-mom-widget-state';
  const NOTE_DRAFT_KEY = 'fi-mom-note-draft';
  const HISTORY_KEY = 'fi-mom-chat-history';
  const MAX_HISTORY = 50;

  const STYLES = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }

    .root {
      position: fixed;
      right: 24px;
      bottom: 24px;
      z-index: 2147483647;
      color: #f8fafc;
    }

    .bubble {
      width: 56px; height: 56px; border-radius: 50%;
      background: linear-gradient(135deg, #7c3aed, #4f46e5);
      box-shadow: 0 10px 30px rgba(76, 29, 149, 0.45);
      cursor: pointer; border: none; color: white;
      display: flex; align-items: center; justify-content: center;
      transition: transform 0.15s ease;
      position: relative;
    }
    .bubble:hover { transform: scale(1.05); }
    .bubble svg { width: 26px; height: 26px; }
    .bubble .dot {
      position: absolute; top: -2px; right: -2px;
      width: 14px; height: 14px; border-radius: 50%;
      background: #f59e0b; color: white;
      font-size: 9px; font-weight: 700;
      display: flex; align-items: center; justify-content: center;
      border: 2px solid #1e1b4b;
    }

    .panel {
      width: 360px;
      max-height: 540px;
      background: #0f172a;
      border-radius: 14px;
      box-shadow: 0 20px 60px rgba(15, 23, 42, 0.55), 0 0 0 1px rgba(148, 163, 184, 0.12);
      display: flex; flex-direction: column;
      overflow: hidden;
      animation: slideUp 0.18s ease;
    }
    @keyframes slideUp {
      from { opacity: 0; transform: translateY(8px); }
      to   { opacity: 1; transform: translateY(0); }
    }

    .header {
      display: flex; align-items: center; gap: 10px;
      padding: 12px 14px;
      background: linear-gradient(135deg, #7c3aed, #4f46e5);
      cursor: move;
    }
    .header h1 { margin: 0; font-size: 13px; font-weight: 600; letter-spacing: 0.2px; flex: 1; }
    .header .status { font-size: 10px; opacity: 0.85; }
    .header button {
      background: rgba(255,255,255,0.15); border: none; color: white;
      width: 26px; height: 26px; border-radius: 6px; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
    }
    .header button:hover { background: rgba(255,255,255,0.28); }

    .tabs {
      display: flex; gap: 0;
      background: #1e293b;
      border-bottom: 1px solid rgba(148, 163, 184, 0.12);
    }
    .tabs button {
      flex: 1;
      background: transparent; border: none; color: #94a3b8;
      padding: 10px 12px; font-size: 12px; font-weight: 500;
      cursor: pointer; transition: color 0.15s, background 0.15s;
      border-bottom: 2px solid transparent;
    }
    .tabs button.active { color: #f8fafc; border-bottom-color: #a78bfa; background: rgba(167,139,250,0.06); }
    .tabs button:hover:not(.active) { color: #cbd5e1; }

    .content { flex: 1; min-height: 240px; overflow: hidden; display: flex; flex-direction: column; }
    .messages { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
    .messages::-webkit-scrollbar { width: 6px; }
    .messages::-webkit-scrollbar-thumb { background: rgba(148,163,184,0.3); border-radius: 3px; }

    .msg { padding: 10px 12px; border-radius: 10px; max-width: 88%; font-size: 13px; line-height: 1.45; word-wrap: break-word; white-space: pre-wrap; }
    .msg.user  { background: linear-gradient(135deg, #7c3aed, #4f46e5); align-self: flex-end; color: white; }
    .msg.bot   { background: rgba(148,163,184,0.12); align-self: flex-start; color: #e2e8f0; }
    .msg.error { background: rgba(239,68,68,0.18); color: #fecaca; align-self: flex-start; }
    .msg.pending { opacity: 0.7; }

    .empty {
      text-align: center; color: #64748b; font-size: 12px; padding: 32px 16px;
      line-height: 1.5;
    }
    .empty strong { color: #cbd5e1; display: block; margin-bottom: 4px; }

    .input-row {
      display: flex; gap: 8px;
      padding: 10px; background: #1e293b;
      border-top: 1px solid rgba(148,163,184,0.12);
    }
    .input-row textarea {
      flex: 1; resize: none; min-height: 36px; max-height: 100px;
      background: #0f172a; color: #f1f5f9; border: 1px solid rgba(148,163,184,0.2);
      border-radius: 8px; padding: 8px 10px; font-size: 13px; font-family: inherit;
      outline: none;
    }
    .input-row textarea:focus { border-color: #a78bfa; }
    .input-row button {
      background: linear-gradient(135deg, #7c3aed, #4f46e5);
      border: none; color: white; border-radius: 8px; padding: 0 14px;
      font-size: 13px; font-weight: 600; cursor: pointer;
      min-width: 64px;
    }
    .input-row button:hover { opacity: 0.92; }
    .input-row button:disabled { opacity: 0.5; cursor: not-allowed; }

    .notes-list { padding: 12px; display: flex; flex-direction: column; gap: 8px; }
    .note { background: rgba(148,163,184,0.08); border: 1px solid rgba(148,163,184,0.14); border-radius: 8px; padding: 8px 10px; font-size: 12px; color: #e2e8f0; }
    .note .meta { font-size: 10px; color: #94a3b8; margin-bottom: 4px; display: flex; justify-content: space-between; }
    .note .text { white-space: pre-wrap; line-height: 1.45; }

    .toast {
      position: absolute; bottom: 56px; left: 50%; transform: translateX(-50%);
      background: rgba(34,197,94,0.95); color: white; padding: 6px 12px;
      border-radius: 6px; font-size: 11px; white-space: nowrap;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      animation: fadeInOut 2.4s ease forwards;
    }
    .toast.err { background: rgba(239,68,68,0.95); }
    @keyframes fadeInOut {
      0% { opacity: 0; transform: translate(-50%, 4px); }
      10%, 80% { opacity: 1; transform: translate(-50%, 0); }
      100% { opacity: 0; transform: translate(-50%, -4px); }
    }
  `;

  function loadState() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
  }
  function saveState(patch) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadState(), ...patch })); } catch {}
  }
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; }
  }
  function saveHistory(history) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-MAX_HISTORY))); } catch {}
  }
  function loadLocalNotes() {
    try { return JSON.parse(localStorage.getItem('fi-mom-local-notes') || '[]'); } catch { return []; }
  }
  function saveLocalNotes(notes) {
    try { localStorage.setItem('fi-mom-local-notes', JSON.stringify(notes.slice(-200))); } catch {}
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }

  window.FiMom.injectAiChatWidget = function injectAiChatWidget(meetingContext) {
    if (window.FiMom.aiChatWidget.injected) return;
    window.FiMom.aiChatWidget.injected = true;

    const host = document.createElement('div');
    host.id = 'fi-mom-widget-host';
    host.style.cssText = 'all: initial; position: fixed; right: 0; bottom: 0; z-index: 2147483647;';
    const shadow = host.attachShadow({ mode: 'closed' });

    const persistedState = loadState();
    const initialState = {
      open: persistedState.open ?? false,
      tab: persistedState.tab || 'chat',
    };

    shadow.innerHTML = `
      <style>${STYLES}</style>
      <div class="root">
        <div class="panel" style="display: ${initialState.open ? 'flex' : 'none'};">
          <div class="header" id="hdr">
            <h1>FI MOM Assistant</h1>
            <span class="status" id="status">·</span>
            <button id="clearChat" title="Clear Chat" style="margin-right: 4px; display: ${initialState.tab === 'chat' ? 'flex' : 'none'};">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
            <button id="close" title="Close">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div class="tabs">
            <button data-tab="chat" class="${initialState.tab === 'chat' ? 'active' : ''}">Ask AI</button>
            <button data-tab="notes" class="${initialState.tab === 'notes' ? 'active' : ''}">Quick Notes</button>
          </div>
          <div class="content" id="content"></div>
        </div>
        <button class="bubble" id="bubble" style="display: ${initialState.open ? 'none' : 'flex'};" title="FI MOM Assistant">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
          </svg>
          <span class="dot" id="dot" style="display: none;"></span>
        </button>
      </div>
    `;

    document.documentElement.appendChild(host);
    window.FiMom.aiChatWidget.host = host;

    const $ = (sel) => shadow.querySelector(sel);
    const panel = $('.panel');
    const bubble = $('#bubble');
    const dotEl = $('#dot');
    const statusEl = $('#status');
    const clearChatBtn = $('#clearChat');
    const content = $('#content');
    let activeTab = initialState.tab;
    let hasDragged = false;

    function renderTab() {
      if (activeTab === 'chat') renderChat();
      else renderNotes();
    }

    function toast(msg, isError = false) {
      const t = document.createElement('div');
      t.className = `toast${isError ? ' err' : ''}`;
      t.textContent = msg;
      $('.root').appendChild(t);
      setTimeout(() => t.remove(), 2400);
    }

    // ── Chat tab ────────────────────────────────────────────────────────────
    function renderChat() {
      const history = loadHistory();
      content.innerHTML = `
        <div class="messages" id="messages"></div>
        <div class="input-row">
          <textarea id="prompt" placeholder="Ask anything about this meeting…" rows="1"></textarea>
          <button id="send">Send</button>
        </div>
      `;
      const messagesEl = $('#messages');
      const promptEl = $('#prompt');
      const sendEl = $('#send');

      function renderMessages() {
        if (history.length === 0) {
          messagesEl.innerHTML = `
            <div class="empty">
              <strong>Ask anything about this meeting.</strong>
              Try: "Summarise the last 5 minutes" or "What did the client agree to?"
            </div>
          `;
          return;
        }
        messagesEl.innerHTML = history
          .map(m => `<div class="msg ${m.role}">${escapeHtml(m.text)}</div>`)
          .join('');
        messagesEl.scrollTop = messagesEl.scrollHeight;
      }
      renderMessages();

      async function send() {
        const text = promptEl.value.trim();
        if (!text) return;
        promptEl.value = '';
        sendEl.disabled = true;
        history.push({ role: 'user', text });
        history.push({ role: 'bot', text: '…thinking…', pending: true });
        renderMessages();

        try {
          const answer = await window.FiMom.askAiChat({
            prompt: text,
            meetingId: meetingContext?.meetingId || null,
            useTranscriptContext: true,
          });
          history.pop();
          history.push({ role: 'bot', text: answer });
          saveHistory(history);
        } catch (err) {
          history.pop();
          history.push({ role: 'error', text: `Error: ${err?.message || String(err)}` });
        } finally {
          sendEl.disabled = false;
          renderMessages();
        }
      }

      sendEl.addEventListener('click', send);
      promptEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
      });
      promptEl.focus();
    }

    // ── Notes tab ───────────────────────────────────────────────────────────
    function renderNotes() {
      const draft = localStorage.getItem(NOTE_DRAFT_KEY) || '';
      const notes = loadLocalNotes();
      content.innerHTML = `
        <div class="messages" id="notesList" style="padding: 0;">
          ${notes.length === 0
            ? `<div class="empty"><strong>No notes yet.</strong>Capture quick observations during the meeting — they sync to the FI MOM app.</div>`
            : `<div class="notes-list">${notes.slice().reverse().map(n => `
                <div class="note">
                  <div class="meta">
                    <span>${new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    <span>${n.delivered === 'queued' ? '⏳ queued' : '✓ synced'}</span>
                  </div>
                  <div class="text">${escapeHtml(n.text)}</div>
                </div>`).join('')}</div>`}
        </div>
        <div class="input-row">
          <textarea id="noteInput" placeholder="Quick note (Ctrl+Enter to save)…">${escapeHtml(draft)}</textarea>
          <button id="saveNote">Save</button>
        </div>
      `;
      const noteInput = $('#noteInput');
      const saveBtn = $('#saveNote');

      noteInput.addEventListener('input', () => {
        localStorage.setItem(NOTE_DRAFT_KEY, noteInput.value);
      });

      async function save() {
        const text = noteInput.value.trim();
        if (!text) return;
        saveBtn.disabled = true;
        try {
          const result = await window.FiMom.saveMeetingNote({
            platform: meetingContext?.platform || null,
            meetingId: meetingContext?.meetingId || null,
            text,
            timestamp: Date.now(),
          });
          const entry = { text, timestamp: Date.now(), delivered: result?.delivered || 'app' };
          saveLocalNotes([...loadLocalNotes(), entry]);
          noteInput.value = '';
          localStorage.removeItem(NOTE_DRAFT_KEY);
          toast(entry.delivered === 'queued' ? 'App offline — note queued' : 'Note saved');
          renderNotes();
        } catch (err) {
          toast(`Save failed: ${err?.message || err}`, true);
        } finally {
          saveBtn.disabled = false;
        }
      }

      saveBtn.addEventListener('click', save);
      noteInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
      });
    }

    // ── Toggle / tabs ───────────────────────────────────────────────────────
    function openPanel() {
      panel.style.display = 'flex';
      bubble.style.display = 'none';
      saveState({ open: true });
      renderTab();
    }
    function closePanel() {
      panel.style.display = 'none';
      bubble.style.display = 'flex';
      saveState({ open: false });
    }
    bubble.addEventListener('click', () => {
      if (hasDragged) {
        hasDragged = false;
        return;
      }
      openPanel();
    });
    $('#close').addEventListener('click', closePanel);

    shadow.querySelectorAll('.tabs button').forEach(btn => {
      btn.addEventListener('click', () => {
        shadow.querySelectorAll('.tabs button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeTab = btn.dataset.tab;
        saveState({ tab: activeTab });
        clearChatBtn.style.display = activeTab === 'chat' ? 'flex' : 'none';
        renderTab();
      });
    });

    clearChatBtn.addEventListener('click', () => {
      if (activeTab === 'chat') {
        saveHistory([]);
        renderTab();
      }
    });

    // ── Drag header / bubble to reposition ──────────────────────────────────
    (function enableDrag() {
      const hdr = $('#hdr');
      const root = $('.root');
      const saved = persistedState.position;
      if (saved && typeof saved.right === 'number' && typeof saved.bottom === 'number') {
        root.style.right = saved.right + 'px';
        root.style.bottom = saved.bottom + 'px';
      }
      let dragging = false, sx = 0, sy = 0, sr = 0, sb = 0;
      let dragTarget = null; // 'hdr' or 'bubble'
      let startX = 0, startY = 0;

      hdr.addEventListener('mousedown', (e) => {
        if (e.target.tagName === 'BUTTON') return;
        dragging = true;
        dragTarget = 'hdr';
        sx = e.clientX; sy = e.clientY;
        sr = parseInt(root.style.right || '24', 10);
        sb = parseInt(root.style.bottom || '24', 10);
        e.preventDefault();
      });

      bubble.addEventListener('mousedown', (e) => {
        dragging = true;
        dragTarget = 'bubble';
        hasDragged = false;
        sx = e.clientX; sy = e.clientY;
        startX = e.clientX; startY = e.clientY;
        sr = parseInt(root.style.right || '24', 10);
        sb = parseInt(root.style.bottom || '24', 10);
        e.preventDefault();
      });

      window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - sx;
        const dy = e.clientY - sy;

        if (dragTarget === 'bubble') {
          const dist = Math.sqrt(Math.pow(e.clientX - startX, 2) + Math.pow(e.clientY - startY, 2));
          if (dist > 5) {
            hasDragged = true;
          }
        }

        const widthLimit = dragTarget === 'bubble' ? 64 : 380;
        const heightLimit = dragTarget === 'bubble' ? 64 : 560;

        const newRight = Math.max(8, Math.min(window.innerWidth - widthLimit, sr - dx));
        const newBottom = Math.max(8, Math.min(window.innerHeight - heightLimit, sb - dy));
        root.style.right = newRight + 'px';
        root.style.bottom = newBottom + 'px';
      });

      window.addEventListener('mouseup', () => {
        if (!dragging) return;
        dragging = false;
        dragTarget = null;
        const right = parseInt(root.style.right || '24', 10);
        const bottom = parseInt(root.style.bottom || '24', 10);
        saveState({ position: { right, bottom } });
      });
    })();

    // Initial render if open
    if (initialState.open) renderTab();
  };

  window.FiMom.removeAiChatWidget = function removeAiChatWidget() {
    if (!window.FiMom.aiChatWidget.injected) return;
    window.FiMom.aiChatWidget.host?.remove();
    window.FiMom.aiChatWidget = { injected: false, host: null };
  };
})();
