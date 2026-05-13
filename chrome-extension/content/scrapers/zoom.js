// FI MOM — Zoom Web Client scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.zoom = {
  platform: 'zoom',

  getMeetingId(url) {
    // https://zoom.us/wc/123456789/... or https://zoom.us/j/123456789
    const match = url.match(/zoom\.us\/(?:wc|j)\/(\d+)/);
    return match ? match[1] : null;
  },

  openParticipantPanel() {
    // Already open if any participant item is visible
    if (document.querySelector([
      '.participants-item',
      '[class*="participants-item"]',
      '[data-participant-id]',
      '[class*="participant-item"]',
    ].join(', '))) return false;

    return clickFirstVisible([
      '[aria-label*="participants" i]',
      '[aria-label*="participant" i]',
      'button[title*="Participants" i]',
      '[class*="participants" i][role="button"]',
      // Zoom Web Client 2024+ toolbar icons
      '[id*="participant" i][role="button"]',
      'button[data-testid*="participant" i]',
    ]);
  },

  getMembers() {
    const members = [];
    const seen = new Set();

    try {
      // Strategy 1: Classic Zoom Web Client selector
      let items = document.querySelectorAll('.participants-item');
      
      // Strategy 2: Obfuscated class containing 'participant-item'
      if (!items.length) items = document.querySelectorAll('[class*="participants-item__item"]');
      
      // Strategy 3: Zoom Web Client 2024+ — uses data-participant-id on video tiles
      if (!items.length) items = document.querySelectorAll('[data-participant-id]');
      
      // Strategy 4: Generic fallback — any listitem with an aria-label in a participants region
      if (!items.length) {
        const panel = document.querySelector(
          '[aria-label*="participants" i], [class*="participants-panel" i], [class*="participant-panel" i], [id*="participants" i]'
        );
        if (panel) items = panel.querySelectorAll('[role="listitem"], [role="option"], li');
      }

      // Strategy 5: Video tile grid name labels
      if (!items.length) {
        items = document.querySelectorAll('[class*="video-avatar" i], [class*="participant-video" i], [class*="user-name" i]');
      }

      items.forEach(el => {
        const nameEl =
          el.querySelector('.participants-item__display-name') ||
          el.querySelector('[class*="display-name"]') ||
          el.querySelector('[class*="participant-name"]') ||
          el.querySelector('[class*="userName"]') ||
          el.querySelector('[class*="user-name"]');

        const raw = nameEl
          ? (nameEl.innerText || nameEl.textContent || '')
          : (el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.textContent || '');
        const name = cleanZoomParticipantName(raw);
        if (!isValidPersonName(name)) return;

        const key = window.FiMom.nameUtils.normalizeNameKey(name);
        if (!key || seen.has(key)) return;
        seen.add(key);
        members.push({ name, email: extractEmail(raw) });
      });
    } catch (err) {
      console.error('[FI-MOM] zoom.getMembers error:', err);
    }

    return members;
  },

  getHost() {
    try {
      const items = document.querySelectorAll(
        '.participants-item, [class*="participants-item"], [data-participant-id]'
      );
      for (const el of items) {
        const hasHostBadge =
          el.querySelector('[aria-label*="host" i]') ||
          el.querySelector('[class*="host-badge"]') ||
          el.querySelector('[class*="co-host"]') ||
          el.querySelector('[class*="isHost" i]');

        if (hasHostBadge) {
          const nameEl =
            el.querySelector('.participants-item__display-name') ||
            el.querySelector('[class*="display-name"]') ||
            el.querySelector('[class*="user-name"]');
          const candidate = cleanZoomParticipantName(nameEl?.innerText || nameEl?.textContent);
          if (isValidPersonName(candidate)) return candidate;
        }

        const label = el.getAttribute('aria-label') || '';
        if (/\bhost\b/i.test(label) && !/co-host/i.test(label)) {
          const nameEl = el.querySelector('[class*="display-name"], [class*="user-name"]');
          const candidate = cleanZoomParticipantName(nameEl?.innerText || nameEl?.textContent || label);
          if (isValidPersonName(candidate)) return candidate;
        }
      }
    } catch (err) {
      console.error('[FI-MOM] zoom.getHost error:', err);
    }
    return null;
  },

  getActiveSpeaker() {
    try {
      const activeSelectors = [
        '.active-speaker',
        '[class*="active-speaker" i]',
        '[class*="is-speaking" i]',
        '[aria-label*="is speaking" i]',
        '[aria-label*="speaking" i]',
      ];

      for (const selector of activeSelectors) {
        const el = document.querySelector(selector);
        const name = extractZoomName(el);
        if (name) return name;
      }

      const labels = document.querySelectorAll('[aria-label]');
      for (const el of labels) {
        const label = el.getAttribute('aria-label') || '';
        if (!/\bspeaking\b/i.test(label)) continue;
        const match = label.match(/^(.+?)\s+(?:is\s+)?speaking/i);
        const name = cleanZoomName(match?.[1] || label);
        if (name) return name;
      }
    } catch (err) {
      console.error('[FI-MOM] zoom.getActiveSpeaker error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    return [
      '.participants-item',
      '[class*="participants-item"]',
      '[data-participant-id]',
      '[role="listitem"][aria-label*="participant" i]',
    ].join(', ');
  },
};

function extractZoomName(el) {
  if (!el) return null;

  const scope = el.closest?.('.participants-item, [class*="participants-item"], [aria-label]') || el;
  const nameEl =
    scope.querySelector?.('.participants-item__display-name') ||
    scope.querySelector?.('[class*="display-name"]') ||
    scope.querySelector?.('[class*="participant-name"]');

  return cleanZoomName(nameEl?.innerText || nameEl?.textContent || scope.getAttribute?.('aria-label') || scope.innerText || scope.textContent);
}

function cleanZoomName(value) {
  const stripped = String(value || '')
    .replace(/\bis speaking\b/gi, '')
    .replace(/\bspeaking\b/gi, '')
    .replace(/\b(host|co-host)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return null;
  return window.FiMom.nameUtils.dedupeRepeatedName(stripped) || null;
}

function cleanZoomParticipantName(value) {
  const stripped = String(value || '')
    .replace(/\bis speaking\b/gi, '')
    .replace(/\bspeaking\b/gi, '')
    .replace(/\b(host|co-host|muted|unmuted|video on|video off)\b/gi, '')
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
  if (/^(participants|chat|share screen|record|reactions|apps|more|leave)$/i.test(name)) return false;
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
