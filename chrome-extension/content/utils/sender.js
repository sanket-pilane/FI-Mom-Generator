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

window.FiMom.sendActiveSpeaker = function sendActiveSpeaker(payload) {
  if (!isContextAlive()) return;
  try {
    chrome.runtime.sendMessage({ type: 'ACTIVE_SPEAKER', payload });
  } catch (err) {
    if (!err?.message?.includes('Extension context invalidated')) {
      console.error('[FI-MOM] sendActiveSpeaker failed:', err);
    }
  }
};

window.FiMom.askAiChat = function askAiChat(payload) {
  return new Promise((resolve, reject) => {
    if (!isContextAlive()) { reject(new Error('Extension context invalidated')); return; }
    try {
      chrome.runtime.sendMessage({ type: 'AI_CHAT_REQUEST', payload }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response || !response.ok) {
          reject(new Error(response?.error || 'AI chat failed'));
          return;
        }
        resolve(response.answer);
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
};

window.FiMom.saveMeetingNote = function saveMeetingNote(payload) {
  return new Promise((resolve, reject) => {
    if (!isContextAlive()) { reject(new Error('Extension context invalidated')); return; }
    try {
      chrome.runtime.sendMessage({ type: 'MEETING_NOTE_SAVE', payload }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response || !response.ok) {
          reject(new Error(response?.error || 'Note save failed'));
          return;
        }
        resolve(response);
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
};

window.FiMom.sendScheduledMeeting = function sendScheduledMeeting(payload) {
  if (!isContextAlive()) return;
  try {
    chrome.runtime.sendMessage({ type: 'SCHEDULED_MEETING_DETECTED', payload });
  } catch (err) {
    if (!err?.message?.includes('Extension context invalidated')) {
      console.error('[FI-MOM] sendScheduledMeeting failed:', err);
    }
  }
};

