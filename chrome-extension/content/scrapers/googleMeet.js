// FI MOM — Google Meet scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.googleMeet = {
  platform: 'google-meet',

  getMeetingId(url) {
    // Meet code format: xxx-xxxx-xxx (lowercase letters, separated by hyphens)
    const match = url.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?:[/?#]|$)/i);
    return match ? match[1].toLowerCase() : null;
  },

  openParticipantPanel() {
    if (document.querySelector('[data-participant-id], [data-self-name]')) return false;
    return clickFirstVisible([
      '[aria-label*="Show everyone" i]',
      '[aria-label*="People" i]',
      '[aria-label*="Participants" i]',
      '[data-tooltip*="Show everyone" i]',
      '[data-tooltip*="People" i]',
    ]);
  },

  getMembers() {
    const members = [];
    const seen = new Set();
    const processedTiles = new WeakSet();

    const addMember = (rawName, email) => {
      const cleaned = cleanName(rawName);
      if (!isValidPersonName(cleaned)) return;
      const key = window.FiMom.nameUtils.normalizeNameKey(cleaned);
      if (!key || seen.has(key)) return;
      seen.add(key);
      members.push({ name: cleaned, email: email || null });
    };

    try {
      const participantEls = document.querySelectorAll('[data-participant-id]');

      participantEls.forEach(el => {
        processedTiles.add(el);
        let name = null;

        const nameEl = el.querySelector('[data-display-name]');
        if (nameEl) {
          name = nameEl.getAttribute('data-display-name') || nameEl.innerText.trim();
        }

        if (!name) {
          name = el.getAttribute('aria-label') || '';
        }

        if (!name) {
          const span = el.querySelector('span');
          if (span) name = span.innerText.trim();
        }

        addMember(name, null);
      });

      const fallbackEls = document.querySelectorAll(
        '[data-self-name], [role="listitem"][aria-label]'
      );

      fallbackEls.forEach(el => {
        const tile = el.closest('[data-participant-id]');
        if (tile && processedTiles.has(tile)) return;

        const ariaLabel = el.getAttribute('aria-label') || '';
        const displayNameEl = el.querySelector?.('[data-display-name]');
        const selfName = el.getAttribute?.('data-self-name');
        const rawName =
          displayNameEl?.getAttribute('data-display-name') ||
          displayNameEl?.innerText ||
          selfName ||
          ariaLabel;

        const name = cleanName(rawName);
        const email = extractEmail(el.innerText || el.textContent || ariaLabel);
        addMember(name, email);
      });

      const tooltipEls = document.querySelectorAll('[data-tooltip-id], [role="tooltip"], [jsname]');
      tooltipEls.forEach(el => {
        const text = el.innerText || '';
        const emailMatch = text.match(/[\w.+%-]+@[\w.-]+\.[a-zA-Z]{2,}/);
        if (emailMatch) {
          const email = emailMatch[0];
          const unassigned = members.find(m => !m.email);
          if (unassigned) unassigned.email = email;
        }
      });
    } catch (err) {
      console.error('[FI-MOM] googleMeet.getMembers error:', err);
    }

    return members;
  },

  getHost() {
    try {
      const all = document.querySelectorAll('[data-participant-id]');
      for (const el of all) {
        const label = el.getAttribute('aria-label') || '';
        if (/meeting host/i.test(label) || /\(you\)/i.test(label)) {
          const nameEl = el.querySelector('[data-display-name]');
          const rawName = nameEl
            ? (nameEl.getAttribute('data-display-name') || nameEl.innerText)
            : label;
          const candidate = cleanName(rawName);
          if (isValidPersonName(candidate)) return candidate;
        }
      }
    } catch (err) {
      console.error('[FI-MOM] googleMeet.getHost error:', err);
    }
    return null;
  },

  getActiveSpeaker() {
    try {
      const speakingSelectors = [
        '[data-is-speaking="true"]',
        '[data-speaking="true"]',
        '[aria-label*="is speaking" i]',
        '[aria-label*="speaking" i]',
      ];

      for (const selector of speakingSelectors) {
        const el = document.querySelector(selector);
        const name = extractGoogleMeetName(el);
        if (name) return name;
      }

      const labels = document.querySelectorAll('[aria-label]');
      for (const el of labels) {
        const label = el.getAttribute('aria-label') || '';
        if (!/\bspeaking\b/i.test(label)) continue;
        const match = label.match(/^(.+?)\s+(?:is\s+)?speaking/i);
        const name = match?.[1] || label;
        if (name) return name;
      }
    } catch (err) {
      console.error('[FI-MOM] googleMeet.getActiveSpeaker error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    return '[data-participant-id], [data-self-name], [role="listitem"], [aria-label*="microphone" i]';
  },
};

function extractGoogleMeetName(el) {
  if (!el) return null;

  const tile = el.closest('[data-participant-id], [data-self-name]') || el;
  const displayNameEl = tile.querySelector?.('[data-display-name]');
  const selfName = tile.getAttribute?.('data-self-name');
  const displayName = displayNameEl?.getAttribute('data-display-name') || displayNameEl?.innerText;
  const aria = tile.getAttribute?.('aria-label');

  return cleanName(displayName || selfName || aria);
}

function cleanName(value) {
  const stripped = String(value || '')
    .replace(/\bis speaking\b/gi, '')
    .replace(/\bspeaking\b/gi, '')
    .replace(/\(you\)/gi, '')
    .replace(/\bmeeting host\b/gi, '')
    .replace(/\(host\)/gi, '')
    .replace(/\bmicrophone\b/gi, '')
    .replace(/\bcamera\b/gi, '')
    .replace(/\b(muted|unmuted)\b/gi, '')
    .replace(/\b(pinned|unpinned)\b/gi, '')
    .replace(/\bpinned to your screen\b/gi, '')
    .replace(/\bhand raised\b/gi, '')
    .replace(/\braise hand\b/gi, '')
    .replace(/\bis presenting\b/gi, '')
    .replace(/\bpresenting\b/gi, '')
    .replace(/\bvideo (?:on|off|paused)\b/gi, '')
    .replace(/\bmic (?:on|off)\b/gi, '')
    .replace(/\b(on|off)\b/gi, '')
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
  if (/^(you|people|chat|activities|present now|more options|leave call|microphone|camera)$/i.test(name)) return false;
  if (!/[a-zA-Z]/.test(name)) return false;

  const lower = name.toLowerCase();
  const NOISE = [
    "you're", 'you are', 'continuously', 'framed', 'framing',
    'turn on', 'turn off', 'turn check', 'tap to', 'click to',
    'video paused', 'video off', 'video on', 'mic off', 'mic on',
    'pin to', 'unpin', 'remove from call', 'present now', 'present to',
    'people in this call', 'more options', 'tile view', 'spotlight',
    'frame_person', 'in this call', 'is presenting',
    'raise hand', 'hand raised', 'lower hand', 'reaction',
  ];
  if (NOISE.some(token => lower.includes(token))) return false;

  const words = name.trim().split(/\s+/);
  if (words.length > 6) return false;

  return true;
}
