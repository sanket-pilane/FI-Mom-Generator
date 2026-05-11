// FI MOM — Service Worker (Manifest V3, ES module)

const APP_URL = 'http://localhost:7734/meeting-detected';
const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 5000;
const POST_TIMEOUT_MS = 3000;

const MEETING_URL_PATTERNS = [
  /^https:\/\/meet\.google\.com\//,
  /^https:\/\/zoom\.us\/(wc|j)\//,
  /^https:\/\/meeting\.zoho\.(com|in)\//,
  /^https:\/\/teams\.(microsoft|live)\.com\//,
  /^https:\/\/[^/]+\.webex\.com\/meet\//,
];

function isMeetingUrl(url) {
  if (!url) return false;
  return MEETING_URL_PATTERNS.some(re => re.test(url));
}

// chrome.storage.session persists across SW restarts within a browser session
async function getSessionMap() {
  const result = await chrome.storage.session.get('sentSessions');
  return result.sentSessions || {};
}

async function setSessionMap(map) {
  await chrome.storage.session.set({ sentSessions: map });
}

async function isAlreadySent(tabId, meetingId) {
  if (!meetingId) return false;
  const map = await getSessionMap();
  return Array.isArray(map[tabId]) && map[tabId].includes(meetingId);
}

async function markSent(tabId, meetingId) {
  if (!meetingId) return;
  const map = await getSessionMap();
  if (!Array.isArray(map[tabId])) map[tabId] = [];
  if (!map[tabId].includes(meetingId)) map[tabId].push(meetingId);
  await setSessionMap(map);
}

// Badge the icon when a meeting tab is detected
function setBadgeActive(tabId) {
  chrome.action.setBadgeText({ text: '●', tabId });
  chrome.action.setBadgeBackgroundColor({ color: '#22c55e', tabId });
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  if (!tab.url || !isMeetingUrl(tab.url)) return;
  setBadgeActive(tabId);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const map = await getSessionMap();
  delete map[tabId];
  await setSessionMap(map);
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab) return;
  if (message.type !== 'MEETING_DETECTED' && message.type !== 'SCRAPE_UPDATE') return;

  const tabId = sender.tab.id;
  const payload = { ...message.payload, tabId };
  const meetingId = payload.meetingId;

  if (message.type === 'MEETING_DETECTED') {
    isAlreadySent(tabId, meetingId).then(already => {
      if (already) {
        console.log('[FI-MOM] Dedup: skipping already-sent session', meetingId);
        return;
      }
      markSent(tabId, meetingId);
      setBadgeActive(tabId);
      postToApp(payload);
    });
  } else {
    // SCRAPE_UPDATE: member list changed — always forward
    setBadgeActive(tabId);
    postToApp(payload);
  }
});

async function postToApp(payload, attempt = 1) {
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);

    const response = await fetch(APP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(tid);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    console.log('[FI-MOM] Payload sent:', payload.platform, payload.meetingId);
  } catch (err) {
    if (attempt < MAX_ATTEMPTS) {
      // Exponential backoff: 5s, 10s, 20s
      // Note: setTimeout in SW may not fire if SW is terminated; acceptable for this use case
      const delay = BASE_DELAY_MS * Math.pow(2, attempt - 1);
      console.log(`[FI-MOM] Retry ${attempt}/${MAX_ATTEMPTS} in ${delay}ms —`, err.message);
      setTimeout(() => postToApp(payload, attempt + 1), delay);
    } else {
      console.log('[FI-MOM] All retries exhausted. App may not be running.', err.message);
    }
  }
}
