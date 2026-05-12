// FI MOM — Webex Web scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.webex = {
  platform: 'webex',

  getMeetingId(url) {
    const meetMatch = url.match(/\/meet\/([^/?#]+)/);
    if (meetMatch) return meetMatch[1];
    const meetingMatch = url.match(/\/meeting\/([^/?#]+)/);
    if (meetingMatch) return meetingMatch[1];
    return null;
  },

  openParticipantPanel() {
    if (document.querySelector('.rosterlist-name, .wx-roster-participant, [class*="roster-participant"]')) return false;
    return clickFirstVisible([
      '[aria-label*="participants" i]',
      '[aria-label*="people" i]',
      'button[title*="Participants" i]',
      'button[title*="People" i]',
      '[class*="participants" i][role="button"]',
      '[class*="roster" i][role="button"]',
    ]);
  },

  getMembers() {
    const members = [];
    const seen = new Set();

    try {
      const SELECTORS = [
        '.rosterlist-name',
        '.wx-roster-participant',
        '[class*="roster-participant"]',
        '[class*="rosterlist-item"]',
        '[class*="participant-list-item"]',
        '[role="listitem"][aria-label]',
      ];

      for (const sel of SELECTORS) {
        const els = document.querySelectorAll(sel);
        if (!els.length) continue;

        els.forEach(el => {
          const raw = el.innerText || el.textContent || el.getAttribute('aria-label') || '';
          const name = cleanWebexParticipantName(raw);
          if (!isValidPersonName(name)) return;

          const email = el.getAttribute('data-email') || extractEmail(raw);
          const key = window.FiMom.nameUtils.normalizeNameKey(name);
          if (!key || seen.has(key)) return;
          seen.add(key);
          members.push({ name, email });
        });

        if (members.length) break; // Found via this selector, stop trying
      }
    } catch (err) {
      console.error('[FI-MOM] webex.getMembers error:', err);
    }

    return members;
  },

  getHost() {
    try {
      const hostEls = document.querySelectorAll(
        '[aria-label*="host" i], [class*="-host"], [data-role="host"]'
      );
      for (const el of hostEls) {
        const candidate = cleanWebexParticipantName(el.innerText || el.textContent);
        if (isValidPersonName(candidate)) return candidate;
      }
    } catch (err) {
      console.error('[FI-MOM] webex.getHost error:', err);
    }
    return null;
  },

  getActiveSpeaker() {
    try {
      const activeSelectors = [
        '[class*="speaking" i]',
        '[class*="active-speaker" i]',
        '[aria-label*="is speaking" i]',
        '[aria-label*="speaking" i]',
      ];

      for (const selector of activeSelectors) {
        const el = document.querySelector(selector);
        const name = cleanWebexSpeakerName(el?.innerText || el?.textContent || el?.getAttribute?.('aria-label'));
        if (name) return name;
      }
    } catch (err) {
      console.error('[FI-MOM] webex.getActiveSpeaker error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    return '.rosterlist-name, .wx-roster-participant, [class*="roster-participant"], [class*="participant-list-item"], [role="listitem"][aria-label]';
  },
};

function cleanWebexSpeakerName(value) {
  const stripped = String(value || '')
    .replace(/\bis speaking\b/gi, '')
    .replace(/\bspeaking\b/gi, '')
    .replace(/\b(host|co-host|presenter)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return null;
  return window.FiMom.nameUtils.dedupeRepeatedName(stripped) || null;
}

function cleanWebexParticipantName(value) {
  const stripped = String(value || '')
    .replace(/\bis speaking\b/gi, '')
    .replace(/\bspeaking\b/gi, '')
    .replace(/\b(host|co-host|presenter|muted|unmuted)\b/gi, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return null;
  return window.FiMom.nameUtils.dedupeRepeatedName(stripped) || null;
}

function clickFirstVisible(selectors) {
  for (const selector of selectors) {
    const els = document.querySelectorAll(selector);
    for (const el of els) {
      if (!isVisible(el)) continue;
      el.click();
      return true;
    }
  }
  return false;
}

function isVisible(el) {
  const rect = el.getBoundingClientRect?.();
  return !!rect && rect.width > 0 && rect.height > 0;
}

function extractEmail(text) {
  return String(text || '').match(/[\w.+%-]+@[\w.-]+\.[a-zA-Z]{2,}/)?.[0] || null;
}

function isValidPersonName(name) {
  if (!name) return false;
  if (name.length < 2 || name.length > 80) return false;
  if (name.includes('\n')) return false;
  if (/^(participants|people|chat|share|record|leave|more)$/i.test(name)) return false;
  if (!/[a-zA-Z]/.test(name)) return false;

  const lower = name.toLowerCase();
  const NOISE = [
    "you're", 'you are', 'continuously', 'framed', 'framing', 'frame_person',
    'turn on', 'turn off', 'turn check',
    'video paused', 'video off', 'video on', 'mic off', 'mic on',
    'pin to', 'unpin', 'pinned', 'remove from call', 'in this call',
    'present now', 'is presenting', 'raise hand', 'hand raised', 'reaction',
  ];
  if (NOISE.some(token => lower.includes(token))) return false;
  if (name.trim().split(/\s+/).length > 6) return false;
  return true;
}
