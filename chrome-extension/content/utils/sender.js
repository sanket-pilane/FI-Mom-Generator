// FI MOM — Message sender to service worker
window.FiMom = window.FiMom || {};

window.FiMom.sendMeetingDetected = function sendMeetingDetected(payload) {
  try {
    chrome.runtime.sendMessage({ type: 'MEETING_DETECTED', payload });
  } catch (err) {
    console.error('[FI-MOM] sendMeetingDetected failed:', err);
  }
};

window.FiMom.sendScrapeUpdate = function sendScrapeUpdate(payload) {
  try {
    chrome.runtime.sendMessage({ type: 'SCRAPE_UPDATE', payload });
  } catch (err) {
    console.error('[FI-MOM] sendScrapeUpdate failed:', err);
  }
};
