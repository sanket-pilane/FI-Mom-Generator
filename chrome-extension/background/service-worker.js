// FI MOM — Service Worker (Manifest V3, ES module)

const APP_BASE = 'http://localhost:7734';
const APP_MEETING_URL = `${APP_BASE}/meeting-detected`;
const APP_MEETING_UPDATE_URL = `${APP_BASE}/meeting-update`;
const APP_ACTIVE_SPEAKER_URL = `${APP_BASE}/active-speaker`;
const APP_LAUNCH_URL = `${APP_BASE}/launch`;
const APP_AI_CHAT_URL = `${APP_BASE}/ai-chat`;
const APP_MEETING_NOTE_URL = `${APP_BASE}/meeting-note`;
const APP_SCHEDULED_MEETING_URL = `${APP_BASE}/scheduled-meeting`;
const AI_CHAT_TIMEOUT_MS = 50000;
const NOTE_TIMEOUT_MS = 5000;
const APP_CUSTOM_SCHEME = 'fi-mom://launch';
const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 5000;
const POST_TIMEOUT_MS = 3000;

const PLATFORM_LABELS = {
  'google-meet': 'Google Meet',
  'zoom': 'Zoom',
  'zoho-meeting': 'Zoho Meeting',
  'teams': 'Microsoft Teams',
  'webex': 'Webex',
};

const MEETING_URL_PATTERNS = [
  /^https:\/\/meet\.google\.com\//,
  /^https:\/\/zoom\.us\/(wc|j|s)\//,
  /^https:\/\/app\.zoom\.us\/(wc|j|s)\//,
  /^https:\/\/(?:[a-z0-9-]+\.)?meeting\.zoho\.(com|in)\//,
  /^https:\/\/(?:[a-z0-9-]+\.)?zohomeetings?\.(com|in)\//,
  /^https:\/\/teams\.(microsoft|live)\.com\//,
  /^https:\/\/[^/]+\.webex\.com\/meet\//,
];

// Safe wrapper — avoids "No tab with id" when tab was closed
async function tabExists(tabId) {
  try {
    await chrome.tabs.get(tabId);
    return true;
  } catch {
    return false;
  }
}

function isMeetingUrl(url) {
  if (!url) return false;
  return MEETING_URL_PATTERNS.some(re => re.test(url));
}

// ─── Session storage helpers ──────────────────────────────────────────────────

async function getSession(key) {
  const r = await chrome.storage.session.get(key);
  return r[key] ?? null;
}

async function setSession(key, value) {
  await chrome.storage.session.set({ [key]: value });
}

async function getSentSessions() {
  return (await getSession('sentSessions')) || {};
}

async function isAlreadySent(tabId, meetingId) {
  if (!meetingId) return false;
  const map = await getSentSessions();
  return Array.isArray(map[tabId]) && map[tabId].includes(meetingId);
}

async function markSent(tabId, meetingId) {
  if (!meetingId) return;
  const map = await getSentSessions();
  if (!Array.isArray(map[tabId])) map[tabId] = [];
  if (!map[tabId].includes(meetingId)) map[tabId].push(meetingId);
  await setSession('sentSessions', map);
}

async function cleanTabSession(tabId) {
  const map = await getSentSessions();
  delete map[tabId];
  await setSession('sentSessions', map);

  const current = await getSession('currentMeeting');
  if (current?.tabId === tabId) {
    await setSession('currentMeeting', null);
    await setSession('appStatus', null);
  }
}

// Keyed storage for alarm and notification payloads — survives SW restarts
async function storePayload(key, data) {
  const store = (await getSession('payloadStore')) || {};
  store[key] = data;
  await setSession('payloadStore', store);
}

async function popPayload(key) {
  const store = (await getSession('payloadStore')) || {};
  const data = store[key] ?? null;
  delete store[key];
  await setSession('payloadStore', store);
  return data;
}

// ─── Badge ────────────────────────────────────────────────────────────────────

function setBadgeActive(tabId) {
  tabExists(tabId).then(exists => {
    if (!exists) return;
    chrome.action.setBadgeText({ text: '●', tabId });
    chrome.action.setBadgeBackgroundColor({ color: '#22c55e', tabId });
  });
}

function clearBadge(tabId) {
  tabExists(tabId).then(exists => {
    if (!exists) return;
    chrome.action.setBadgeText({ text: '', tabId });
  });
}

// ─── Notifications ────────────────────────────────────────────────────────────

async function showMeetingNotification(payload) {
  const notifId = `fi-mom-${payload.tabId}`;
  const label = PLATFORM_LABELS[payload.platform] || payload.platform;
  const memberCount = payload.members?.length || 0;

  const parts = [];
  if (payload.host) parts.push(`Host: ${payload.host}`);
  parts.push(`${memberCount} participant${memberCount !== 1 ? 's' : ''}`);
  if (payload.meetingId) parts.push(`ID: ${payload.meetingId}`);

  // Store payload so button/click handlers can retrieve it after SW restart
  await storePayload(`notif:${notifId}`, payload);

  chrome.notifications.create(notifId, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title: `${label} meeting detected`,
    message: parts.join(' · '),
    buttons: [
      { title: 'Launch FI MOM' },
      { title: 'Dismiss' },
    ],
    requireInteraction: true,
    priority: 2,
  }, () => {
    if (chrome.runtime.lastError) {
      console.warn('[FI-MOM] notifications.create failed:', chrome.runtime.lastError.message);
    }
  });
}

// Update notification message when participant data enriches (SCRAPE_UPDATE)
function updateMeetingNotification(tabId, payload) {
  const notifId = `fi-mom-${tabId}`;
  const memberCount = payload.members?.length || 0;
  const parts = [];
  if (payload.host) parts.push(`Host: ${payload.host}`);
  parts.push(`${memberCount} participant${memberCount !== 1 ? 's' : ''}`);
  if (payload.meetingId) parts.push(`ID: ${payload.meetingId}`);
  // update() no-ops silently if notification was already dismissed — fine
  chrome.notifications.update(notifId, { message: parts.join(' · ') });
}

chrome.notifications.onButtonClicked.addListener(async (notifId, buttonIndex) => {
  chrome.notifications.clear(notifId);
  if (buttonIndex !== 0) return; // Dismiss clicked
  const payload = await popPayload(`notif:${notifId}`);
  await launchApp(payload);
});

chrome.notifications.onClicked.addListener(async (notifId) => {
  if (!notifId.startsWith('fi-mom-')) return;
  chrome.notifications.clear(notifId);
  const payload = await popPayload(`notif:${notifId}`);
  await launchApp(payload);
});

// ─── App launch / focus ───────────────────────────────────────────────────────

async function launchApp(payload) {
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);

    const response = await fetch(APP_LAUNCH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
      signal: controller.signal,
    });

    clearTimeout(tid);

    if (response.ok) {
      await setSession('appStatus', 'connected');
      console.log('[FI-MOM] App focused via localhost.');
      return;
    }
  } catch {
    // App not running — fall through to custom scheme
  }

  // Fallback: custom URL scheme. Tauri app must register fi-mom: protocol.
  await setSession('appStatus', 'offline');
  console.log('[FI-MOM] App not running. Opening fi-mom:// custom scheme.');
  chrome.tabs.create({ url: APP_CUSTOM_SCHEME });
}

// ─── Tab / navigation listeners ───────────────────────────────────────────────

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  if (!tab.url || !isMeetingUrl(tab.url)) return;
  setBadgeActive(tabId);
});

// webNavigation is more reliable than tabs.onUpdated for SPA navigations
chrome.webNavigation.onCompleted.addListener(
  (details) => {
    if (details.frameId !== 0) return; // Top frame only
    setBadgeActive(details.tabId);
  },
  { url: [
      { hostEquals: 'meet.google.com' },
      { hostEquals: 'zoom.us', pathContains: '/wc/' },
      { hostEquals: 'zoom.us', pathContains: '/j/' },
      { hostEquals: 'zoom.us', pathContains: '/s/' },
      { hostEquals: 'app.zoom.us', pathContains: '/wc/' },
      { hostEquals: 'app.zoom.us', pathContains: '/j/' },
      { hostEquals: 'app.zoom.us', pathContains: '/s/' },
      { hostEquals: 'meeting.zoho.com' },
      { hostEquals: 'meeting.zoho.in' },
      { hostSuffix: 'zohomeeting.com' },
      { hostSuffix: 'zohomeeting.in' },
      { hostSuffix: 'zohomeetings.com' },
      { hostEquals: 'teams.microsoft.com' },
      { hostEquals: 'teams.live.com' },
      { hostContains: '.webex.com', pathContains: '/meet' },
    ],
  }
);

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await cleanTabSession(tabId);
  clearBadge(tabId);
});

// ─── Message handler (content scripts + popup) ────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'LAUNCH_APP') {
    getSession('currentMeeting').then(meeting => launchApp(meeting));
    return;
  }

  if (message.type === 'REFRESH_PARTICIPANTS') {
    // Re-inject the content script's participant scraper on the meeting tab
    getSession('currentMeeting').then(async meeting => {
      if (!meeting?.tabId) { sendResponse({ ok: false, reason: 'no active meeting' }); return; }
      const exists = await tabExists(meeting.tabId);
      if (!exists) { sendResponse({ ok: false, reason: 'tab closed' }); return; }
      try {
        await chrome.scripting.executeScript({
          target: { tabId: meeting.tabId },
          func: () => {
            // Reset the init flag so the scraper can re-run
            window.__fiMomInitialized = false;
            // Force immediate re-scrape via the already-loaded scraper
            const ns = window.FiMom;
            if (!ns?.scrapers) return;
            const host = location.hostname;
            const scraperMap = {
              'meet.google.com': ns.scrapers.googleMeet,
              'zoom.us': ns.scrapers.zoom,
              'app.zoom.us': ns.scrapers.zoom,
              'teams.microsoft.com': ns.scrapers.teams,
              'teams.live.com': ns.scrapers.teams,
            };
            const scraper = scraperMap[host];
            if (!scraper) return;
            const members = scraper.getMembers();
            const host_ = scraper.getHost();
            if (members.length > 0 || host_) {
              chrome.runtime.sendMessage({
                type: 'SCRAPE_UPDATE',
                payload: {
                  platform: scraper.platform,
                  meetingUrl: location.href,
                  meetingId: scraper.getMeetingId(location.href),
                  host: host_,
                  members,
                  detectedAt: new Date().toISOString(),
                }
              });
            }
          },
        });
        sendResponse({ ok: true });
      } catch (err) {
        sendResponse({ ok: false, reason: err.message });
      }
    });
    return true;
  }

  if (message.type === 'AI_CHAT_REQUEST') {
    handleAiChatRequest(message.payload)
      .then(answer => sendResponse({ ok: true, answer }))
      .catch(err => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true; // keep channel open for async response
  }

  if (message.type === 'MEETING_NOTE_SAVE') {
    handleMeetingNoteSave(message.payload)
      .then(result => sendResponse({ ok: true, ...result }))
      .catch(err => sendResponse({ ok: false, error: err?.message || String(err) }));
    return true;
  }

  if (message.type === 'SCHEDULED_MEETING_DETECTED') {
    postScheduledMeetingToApp(message.payload);
    return;
  }

  if (message.type === 'EMAIL_SCAN_STATUS') {
    chrome.storage.session.set({ fiMomScanStatus: message.status });
    return;
  }

  if (!sender.tab) return;
  if (message.type !== 'MEETING_DETECTED' && message.type !== 'SCRAPE_UPDATE' && message.type !== 'ACTIVE_SPEAKER') return;

  const tabId = sender.tab.id;
  const payload = { ...message.payload, tabId };
  const meetingId = payload.meetingId;

  if (message.type === 'ACTIVE_SPEAKER') {
    postActiveSpeakerToApp(payload);
    return;
  }

  if (message.type === 'MEETING_DETECTED') {
    isAlreadySent(tabId, meetingId).then(async already => {
      if (already) {
        console.log('[FI-MOM] Dedup: skipping already-sent session', meetingId);
        return;
      }
      await markSent(tabId, meetingId);
      await setSession('currentMeeting', { ...payload, detectedAt: payload.detectedAt });
      setBadgeActive(tabId);
      await showMeetingNotification(payload);
      postToApp(payload);
    });
  } else {
    // SCRAPE_UPDATE: member list changed — update session + notification
    setSession('currentMeeting', { ...payload, detectedAt: payload.detectedAt });
    setBadgeActive(tabId);
    updateMeetingNotification(tabId, payload);
    postMeetingUpdateToApp(payload);
  }
});

// ─── POST to app + alarm-based retry ─────────────────────────────────────────

async function postToApp(payload, attempt = 1) {
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);

    const response = await fetch(APP_MEETING_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(tid);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    await setSession('appStatus', 'connected');
    console.log('[FI-MOM] Payload sent:', payload.platform, payload.meetingId);
  } catch (err) {
    await setSession('appStatus', 'offline');

    if (attempt < MAX_ATTEMPTS) {
      // chrome.alarms survive SW restarts; minimum delay is 1 minute in production Chrome
      const alarmName = `fi-mom-retry:${payload.tabId}:${payload.meetingId}:${attempt}`;
      const delayMin = (BASE_DELAY_MS * Math.pow(2, attempt - 1)) / 60000;
      await storePayload(`alarm:${alarmName}`, { payload, attempt: attempt + 1 });
      chrome.alarms.create(alarmName, { delayInMinutes: Math.max(delayMin, 0.1) });
      console.log(`[FI-MOM] Retry ${attempt}/${MAX_ATTEMPTS} scheduled —`, err.message);
    } else {
      console.log('[FI-MOM] Retries exhausted. App not running?', err.message);
    }
  }
}

async function postMeetingUpdateToApp(payload) {
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);

    const response = await fetch(APP_MEETING_UPDATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(tid);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    await setSession('appStatus', 'connected');
    console.log('[FI-MOM] Meeting update sent:', payload.platform, payload.members?.length || 0);
  } catch (err) {
    console.log('[FI-MOM] Meeting update skipped. App not reachable?', err.message);
  }
}

async function postActiveSpeakerToApp(payload) {
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);

    const response = await fetch(APP_ACTIVE_SPEAKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(tid);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch {
    // Best-effort hint only. Meeting detection retry handles app launch/connect.
  }
}

async function postScheduledMeetingToApp(payload) {
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);

    const response = await fetch(APP_SCHEDULED_MEETING_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(tid);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    console.log('[FI-MOM] Scheduled meeting sent to app:', payload.title);
  } catch (err) {
    console.warn('[FI-MOM] Scheduled meeting relay failed:', err?.message || err);
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith('fi-mom-retry:')) return;
  const data = await popPayload(`alarm:${alarm.name}`);
  if (!data) return;
  await postToApp(data.payload, data.attempt);
});

// ─── AI chat + notes ─────────────────────────────────────────────────────────

async function handleAiChatRequest(payload) {
  const prompt = String(payload?.prompt || '').trim();
  if (!prompt) throw new Error('Empty prompt');

  // Path 1: try the desktop app first.
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), AI_CHAT_TIMEOUT_MS);
    const response = await fetch(APP_AI_CHAT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        meetingId: payload?.meetingId || null,
        useTranscriptContext: payload?.useTranscriptContext !== false,
      }),
      signal: controller.signal,
    });
    clearTimeout(tid);
    if (response.ok) {
      const data = await response.json();
      if (data?.answer) {
        await setSession('appStatus', 'connected');
        return data.answer;
      }
    }
    // fall through to direct path
  } catch {
    // app unreachable / aborted — try direct path
  }

  // Path 2: direct Gemini fallback, only if user configured a key in extension.
  const direct = await chrome.storage.local.get(['fiMomGeminiKey']);
  const geminiKey = direct?.fiMomGeminiKey;
  if (!geminiKey) {
    throw new Error('App not reachable and no fallback Gemini key set. Open the extension popup → Settings to add one.');
  }

  return callGeminiDirect(geminiKey, prompt);
}

async function callGeminiDirect(apiKey, prompt) {
  const model = 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 1024 },
    system_instruction: { parts: [{ text: 'You are FI MOM, an in-meeting assistant. Answer concisely. If you do not have meeting context, say so plainly.' }] },
  };
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gemini error ${response.status}: ${errText.slice(0, 200)}`);
  }
  const data = await response.json();
  const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!answer) throw new Error('Gemini returned empty response');
  return answer;
}

async function handleMeetingNoteSave(payload) {
  const text = String(payload?.text || '').trim();
  if (!text) throw new Error('Empty note');

  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), NOTE_TIMEOUT_MS);
    const response = await fetch(APP_MEETING_NOTE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        platform: payload?.platform || null,
        meetingId: payload?.meetingId || null,
        text,
        timestamp: payload?.timestamp || Date.now(),
      }),
      signal: controller.signal,
    });
    clearTimeout(tid);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await setSession('appStatus', 'connected');
    return { delivered: 'app' };
  } catch (err) {
    // Queue locally for next attempt when app comes online.
    const queue = (await chrome.storage.local.get(['fiMomNoteQueue']))?.fiMomNoteQueue || [];
    queue.push({ ...payload, text, queuedAt: Date.now() });
    await chrome.storage.local.set({ fiMomNoteQueue: queue.slice(-100) });
    return { delivered: 'queued', reason: err?.message || 'app offline' };
  }
}

async function flushNoteQueue() {
  const queue = (await chrome.storage.local.get(['fiMomNoteQueue']))?.fiMomNoteQueue || [];
  if (!queue.length) return;
  const remaining = [];
  for (const item of queue) {
    try {
      const response = await fetch(APP_MEETING_NOTE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch {
      remaining.push(item);
    }
  }
  await chrome.storage.local.set({ fiMomNoteQueue: remaining });
}

chrome.alarms.create('fi-mom-note-flush', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'fi-mom-note-flush') await flushNoteQueue();
});
