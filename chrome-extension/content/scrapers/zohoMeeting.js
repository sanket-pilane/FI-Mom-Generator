// FI MOM — Zoho Meeting scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.zohoMeeting = {
  platform: 'zoho-meeting',

  getMeetingId(url) {
    const joinMatch = url.match(/\/meeting\/(?:join|view|session)\/([^/?#]+)/);
    if (joinMatch) return joinMatch[1];
    return null;
  },

  openParticipantPanel() {
    if (document.querySelector('#participantList, .participant-list, .attendee-name, [class*="attendee-list"]')) return false;
    return clickFirstVisible([
      '[aria-label*="participants" i]',
      '[aria-label*="attendees" i]',
      'button[title*="Participants" i]',
      'button[title*="Attendees" i]',
      '[class*="participant" i][role="button"]',
      '[class*="attendee" i][role="button"]',
    ]);
  },

  getMembers() {
    const members = [];
    const seen = new Set();

    try {
      // Try container-first approach
      const container = document.querySelector(
        '#participantList, .participant-list, [class*="attendee-list"], [class*="participant-list"]'
      );

      const items = container
        ? container.querySelectorAll('li, [class*="attendee-item"], [class*="participant-item"]')
        : document.querySelectorAll('.attendee-name, [class*="attendee-name"], [class*="participant-name"], [role="listitem"][aria-label]');

      items.forEach(el => {
        let stripped = (el.innerText || el.textContent || '')
          .replace(/\(Host\)/gi, '')
          .replace(/\(Co-Host\)/gi, '')
          .replace(/\s*\(.*?\)\s*/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        let name = window.FiMom.nameUtils.dedupeRepeatedName(stripped);
        const email = el.getAttribute('data-email') || extractEmail(el.innerText || el.textContent || el.getAttribute('aria-label') || '');

        if (!name && email) {
          const prefix = email.split('@')[0];
          name = prefix
            .replace(/[\._-]/g, ' ')
            .split(/\s+/)
            .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(' ');
        }

        if (!isValidPersonName(name)) return;

        const key = window.FiMom.nameUtils.normalizeNameKey(name);
        if (!key || seen.has(key)) return;
        seen.add(key);
        members.push({ name, email: email || null });
      });
    } catch (err) {
      console.error('[FI-MOM] zohoMeeting.getMembers error:', err);
    }

    return members;
  },

  getHost() {
    try {
      const container = document.querySelector(
        '#participantList, .participant-list, [class*="attendee-list"]'
      );
      const scope = container || document;
      const items = scope.querySelectorAll(
        'li, [class*="attendee-item"], [class*="participant-item"], .attendee-name'
      );

      for (const el of items) {
        const text = el.innerText || el.textContent || '';
        if (/\(Host\)/i.test(text)) {
          const stripped = text
            .replace(/\(Host\)/gi, '')
            .replace(/\s*\(.*?\)\s*/g, '')
            .replace(/\s+/g, ' ')
            .trim();
          const candidate = window.FiMom.nameUtils.dedupeRepeatedName(stripped);
          if (isValidPersonName(candidate)) return candidate;
        }
      }
    } catch (err) {
      console.error('[FI-MOM] zohoMeeting.getHost error:', err);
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
        const name = cleanZohoSpeakerName(el?.innerText || el?.textContent || el?.getAttribute?.('aria-label'));
        if (name) return name;
      }
    } catch (err) {
      console.error('[FI-MOM] zohoMeeting.getActiveSpeaker error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    return '#participantList, .participant-list, .attendee-name, [class*="attendee-list"], [class*="participant-list"], [role="listitem"][aria-label]';
  },
};

function cleanZohoSpeakerName(value) {
  const stripped = String(value || '')
    .replace(/\bis speaking\b/gi, '')
    .replace(/\bspeaking\b/gi, '')
    .replace(/\b(host|co-host|presenter)\b/gi, '')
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
  if (/^(participants|attendees|chat|share|record|leave|more)$/i.test(name)) return false;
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
