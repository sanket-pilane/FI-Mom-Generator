// FI MOM — Service Worker (Manifest V3, ES module)

const APP_BASE = 'http://localhost:7734';
const APP_MEETING_URL = `${APP_BASE}/meeting-detected`;
const APP_LAUNCH_URL = `${APP_BASE}/launch`;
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
  /^https:\/\/zoom\.us\/(wc|j)\//,
  /^https:\/\/app\.zoom\.us\/wc\//,
  /^https:\/\/meeting\.zoho\.(com|in)\//,
  /^https:\/\/zohomeetings\.com\//,
  /^https:\/\/teams\.(microsoft|live)\.com\//,
  /^https:\/\/[^/]+\.webex\.com\/meet\//,
];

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
  chrome.action.setBadgeText({ text: '●', tabId });
  chrome.action.setBadgeBackgroundColor({ color: '#22c55e', tabId });
}

function clearBadge(tabId) {
  chrome.action.setBadgeText({ text: '', tabId });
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
    iconUrl: 'icons/icon128.png',
    title: `${label} meeting detected`,
    message: parts.join(' · '),
    buttons: [
      { title: 'Launch FI MOM' },
      { title: 'Dismiss' },
    ],
    requireInteraction: true,
    priority: 2,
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
  {
    url: [
      { hostEquals: 'meet.google.com' },
      { hostEquals: 'zoom.us', pathContains: '/wc/' },
      { hostEquals: 'zoom.us', pathContains: '/j/' },
      { hostEquals: 'app.zoom.us', pathContains: '/wc/' },
      { hostEquals: 'meeting.zoho.com' },
      { hostEquals: 'meeting.zoho.in' },
      { hostEquals: 'zohomeetings.com' },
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

chrome.runtime.onMessage.addListener((message, sender) => {
  // LAUNCH_APP comes from popup or content script — no tab restriction
  if (message.type === 'LAUNCH_APP') {
    getSession('currentMeeting').then(meeting => launchApp(meeting));
    return;
  }

  if (!sender.tab) return;
  if (message.type !== 'MEETING_DETECTED' && message.type !== 'SCRAPE_UPDATE') return;

  const tabId = sender.tab.id;
  const payload = { ...message.payload, tabId };
  const meetingId = payload.meetingId;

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
    postToApp(payload);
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

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith('fi-mom-retry:')) return;
  const data = await popPayload(`alarm:${alarm.name}`);
  if (!data) return;
  await postToApp(data.payload, data.attempt);
});
