// FI MOM — Zoom Web Client scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.zoom = {
  platform: 'zoom',

  getMeetingId(url) {
    // Matches:
    // https://zoom.us/wc/123456789/join
    // https://app.zoom.us/wc/join/123456789
    // https://zoom.us/j/123456789
    // Supports subdomains like app.zoom.us or us02web.zoom.us
    const match = url.match(/zoom\.us\/(?:wc|j)\/(?:join\/|start\/)?(\d+)/) || url.match(/zoom\.us\/wc\/(\d+)/);
    return match ? match[1] : null;
  },

  openParticipantPanel() {
    // [data-participant-id] intentionally omitted — it matches video tiles, not the panel
    if (document.querySelector([
      '.participants-item',
      '[class*="participants-item"]',
      '[class*="participant-item"]',
      '[class*="participants-panel"]',
    ].join(', '))) return false;

    // Use button prefix first — avoids accidentally clicking panel containers that share the same aria-label
    return clickFirstVisible([
      'button[aria-label*="participants" i]',
      'button[aria-label*="participant" i]',
      'button[title*="Participants" i]',
      'button[data-testid*="participant" i]',
      'button[data-testid*="people" i]',
      // Fallback: interactive non-button elements
      '[aria-label*="participants" i][role="button"]',
      '[id*="participant" i][role="button"]',
      '[class*="participants" i][role="button"]',
    ]);
  },

  getMembers() {
    const members = [];
    const seen = new Set();

    const addMember = (rawName, rawForEmail) => {
      const name = cleanZoomParticipantName(rawName);
      if (!isValidPersonName(name)) return;
      const key = window.FiMom.nameUtils.normalizeNameKey(name);
      if (!key || seen.has(key)) return;
      seen.add(key);
      members.push({ name, email: extractEmail(rawForEmail || rawName) });
    };

    try {
      // Strategy 1: Classic Zoom Web Client selector
      let items = document.querySelectorAll('.participants-item');

      // Strategy 2: Obfuscated class containing 'participants-item__item'
      if (!items.length) items = document.querySelectorAll('[class*="participants-item__item"]');

      // Strategy 3: Scoped data-participant-id inside participants panel (not video tiles)
      if (!items.length) {
        const panel = document.querySelector(
          '[class*="participants-panel"], [class*="participant-panel"]'
        );
        if (panel) {
          items = panel.querySelectorAll('[data-participant-id]');
          if (!items.length) items = panel.querySelectorAll('[role="listitem"], [role="option"], li');
        }
      }

      // Strategy 4: Generic listitem fallback inside any participants region
      if (!items.length) {
        const panel = document.querySelector(
          '[aria-label*="participants" i]:not(button):not([role="button"]), [id*="participants" i]'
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
        addMember(raw, raw);
      });

      // Strategy 6: Aria-label scan inside participants panel — always runs, dedup handles overlaps
      const ariaPanel = document.querySelector(
        '[aria-label*="participants" i]:not(button):not([role="button"]), ' +
        '[class*="participants-panel" i], [class*="participant-panel" i], [id*="participants" i]'
      );
      if (ariaPanel) {
        ariaPanel.querySelectorAll('[aria-label]:not([aria-label=""])').forEach(el => {
          if (el === ariaPanel) return;
          // Skip interactive and form controls — these are UI chrome, not participants
          if (['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A'].includes(el.tagName)) return;
          if (el.getAttribute('role') === 'button') return;
          const label = el.getAttribute('aria-label') || '';
          // Skip section headers: "Participants (3)", "participants", search/filter labels
          if (/\(\d+\)/.test(label) || /^participants?$/i.test(label.trim())) return;
          if (/^(search|filter|all|muted|unmuted|waiting|lobby|admitted|in meeting)/i.test(label.trim())) return;
          // Zoom aria-label format: "John Doe, host, muted" — first comma segment is name
          const namePart = label.split(/[,;]/)[0].trim();
          addMember(namePart, label);
        });
      }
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
    // [data-participant-id] removed — matches video tiles, causes waitFor to resolve prematurely
    // aria-label selector added — detects panel container quickly even with obfuscated class names;
    // MutationObserver in index.js handles participant rendering after panel appears
    return [
      '.participants-item',
      '[class*="participants-item"]',
      '[class*="participants-panel"]',
      '[class*="participant-panel"]',
      '[data-testid*="participants-panel" i]',
      '[data-testid*="participant-item" i]',
      '[aria-label*="participants" i]:not(button):not([role="button"])',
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
