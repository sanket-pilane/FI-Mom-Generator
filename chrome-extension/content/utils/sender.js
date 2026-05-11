// FI MOM — Message sender to service worker
window.FiMom = window.FiMom || {};

function isContextAlive() {
  try { return !!chrome.runtime?.id; } catch (_) { return false; }
}

window.FiMom.sendMeetingDetected = function sendMeetingDetected(payload) {
  if (!isContextAlive()) return;
  try {
    chrome.runtime.sendMessage({ type: 'MEETING_DETECTED', payload });
  } catch (err) {
    if (!err?.message?.includes('Extension context invalidated')) {
      console.error('[FI-MOM] sendMeetingDetected failed:', err);
    }
  }
};

window.FiMom.sendScrapeUpdate = function sendScrapeUpdate(payload) {
  if (!isContextAlive()) return;
  try {
    chrome.runtime.sendMessage({ type: 'SCRAPE_UPDATE', payload });
  } catch (err) {
    if (!err?.message?.includes('Extension context invalidated')) {
      console.error('[FI-MOM] sendScrapeUpdate failed:', err);
    }
  }
};
