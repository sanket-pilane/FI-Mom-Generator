// FI MOM — Microsoft Teams Web scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.teams = {
  platform: 'teams',

  getMeetingId(url) {
    try {
      const u = new URL(url);
      const param = u.searchParams.get('meetingId') || u.searchParams.get('meeting_id');
      if (param) return param;

      const fragMatch = url.match(/\/meetings\/[^/]+\/([A-Za-z0-9%_=-]{10,})/);
      if (fragMatch) return decodeURIComponent(fragMatch[1]);

      // Teams join URLs follow these patterns — require explicit meeting path
      const meetupMatch = url.match(/\/_#\/(?:l\/meetup-join|meet)\/([A-Za-z0-9%_=-]{10,})/);
      if (meetupMatch) return decodeURIComponent(meetupMatch[1]);

      const joinMatch = url.match(/\/meetup-join\/([A-Za-z0-9%_=-]{10,})/);
      if (joinMatch) return decodeURIComponent(joinMatch[1]);

      // No meeting ID found — home/calendar/chat pages should not trigger detection
      return null;
    } catch {
      return null;
    }
  },

  openParticipantPanel() {
    if (document.querySelector([
      '[data-tid="roster-participant"]',
      '[data-tid*="participant-item"]',
      // New Teams 2024+
      '[data-testid*="participant" i]',
      '[class*="participantItem" i]',
    ].join(', '))) return false;
    // Use button prefix — avoids clicking People panel container that shares aria-label with button
    return clickFirstVisible([
      '[data-tid*="roster-button" i]',
      'button[aria-label*="People" i]',
      'button[aria-label*="Participants" i]',
      'button[title*="People" i]',
      'button[title*="Participants" i]',
      'button[data-testid*="people" i]',
      'button[data-testid*="roster" i]',
      'button[id*="roster" i]',
      // Fallback: non-button interactive
      '[data-testid*="people" i][role="button"]',
      '[data-testid*="roster" i][role="button"]',
    ]);
  },

  getMembers() {
    const members = [];
    const seen = new Set();

    const addMember = (rawName, email) => {
      const name = cleanTeamsParticipantName(rawName);
      if (!isValidPersonName(name)) return;
      const key = window.FiMom.nameUtils.normalizeNameKey(name);
      if (!key || seen.has(key)) return;
      seen.add(key);
      members.push({ name, email: email || null });
    };

    try {
      // Strategy 1: Old Teams — data-tid attributes
      let participantEls = document.querySelectorAll(
        '[data-tid="roster-participant"], [data-tid*="participant-item"], [data-tid*="roster"] [role="listitem"]'
      );

      // Strategy 2: New Teams 2024+ — data-testid attributes
      if (!participantEls.length) {
        participantEls = document.querySelectorAll(
          '[data-testid*="participant" i], [data-testid*="roster-cell" i], [data-testid*="roster-item" i]'
        );
      }

      // Strategy 3: Fallback — role=listitem inside a people panel
      if (!participantEls.length) {
        const panel = document.querySelector(
          '[aria-label*="People" i], [aria-label*="Participants" i], [data-testid*="roster" i]'
        );
        if (panel) {
          participantEls = panel.querySelectorAll('[role="listitem"], [role="option"], li');
        }
      }

      participantEls.forEach(el => {
        const nameEl =
          el.querySelector('[data-tid="roster-participant-name"]') ||
          el.querySelector('[data-tid*="participant-name"]') ||
          el.querySelector('[data-tid*="name"]') ||
          el.querySelector('[data-testid*="name" i]') ||
          el.querySelector('[class*="participantName" i]') ||
          el.querySelector('[class*="participant-name" i]');

        const rawName = nameEl
          ? (nameEl.innerText || nameEl.textContent || '')
          : (el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.textContent || '');

        const text = el.innerText || el.textContent || el.getAttribute('aria-label') || '';
        const email = extractEmail(el.getAttribute('data-object-id') || el.getAttribute('data-user-id') || text);
        addMember(rawName, email);
      });

      // Strategy 4: Aria-label scan in People panel — always runs, dedup handles overlaps
      const rosterPanel = document.querySelector(
        '[aria-label*="People" i]:not(button):not([role="button"]), ' +
        '[aria-label*="Participants" i]:not(button):not([role="button"]), ' +
        '[data-testid*="roster" i], [data-tid*="roster" i]'
      );
      if (rosterPanel) {
        rosterPanel.querySelectorAll('[aria-label]:not([aria-label=""])').forEach(el => {
          if (el === rosterPanel) return;
          // Skip interactive and form controls
          if (['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A'].includes(el.tagName)) return;
          if (el.getAttribute('role') === 'button') return;
          const label = el.getAttribute('aria-label') || '';
          // Skip: "People (5)", "Participants", "Search", pure numbers, section headers
          if (/\(\d+\)/.test(label) || /^(People|Participants|Search)$/i.test(label.trim())) return;
          if (/^\d+$/.test(label.trim())) return;
          if (/^(search|filter|in meeting|waiting|lobby|admitted)/i.test(label.trim())) return;
          // Teams aria-label: "John Doe, Organizer" or "Jane Smith (Waiting in lobby)"
          const namePart = label.split(/[,(/]/)[0].trim();
          const email = extractEmail(el.getAttribute('data-object-id') || el.getAttribute('data-user-id') || label);
          addMember(namePart, email);
        });
      }
    } catch (err) {
      console.error('[FI-MOM] teams.getMembers error:', err);
    }

    return members;
  },

  getHost() {
    try {
      const participantEls = document.querySelectorAll(
        '[data-tid="roster-participant"], [data-tid*="participant-item"], [data-testid*="participant" i], [data-testid*="roster-item" i]'
      );

      for (const el of participantEls) {
        const roleEl =
          el.querySelector('[data-tid="roster-participant-role"]') ||
          el.querySelector('[data-tid*="role"]') ||
          el.querySelector('[data-testid*="role" i]') ||
          el.querySelector('[class*="role" i]');

        if (roleEl && /organizer|presenter/i.test(roleEl.innerText || '')) {
          const nameEl =
            el.querySelector('[data-tid="roster-participant-name"]') ||
            el.querySelector('[data-tid*="name"]') ||
            el.querySelector('[data-testid*="name" i]') ||
            el.querySelector('[class*="participantName" i]');
          const candidate = cleanTeamsParticipantName(nameEl?.innerText || nameEl?.textContent);
          if (isValidPersonName(candidate)) return candidate;
        }
      }
    } catch (err) {
      console.error('[FI-MOM] teams.getHost error:', err);
    }
    return null;
  },

  getActiveSpeaker() {
    try {
      const activeSelectors = [
        '[data-tid*="speaking" i]',
        '[class*="speaking" i]',
        '[aria-label*="is speaking" i]',
        '[aria-label*="speaking" i]',
      ];

      for (const selector of activeSelectors) {
        const el = document.querySelector(selector);
        const name = extractTeamsName(el);
        if (name) return name;
      }

      const labels = document.querySelectorAll('[aria-label]');
      for (const el of labels) {
        const label = el.getAttribute('aria-label') || '';
        if (!/\bspeaking\b/i.test(label)) continue;
        const match = label.match(/^(.+?)\s+(?:is\s+)?speaking/i);
        const name = cleanTeamsName(match?.[1] || label);
        if (name) return name;
      }
    } catch (err) {
      console.error('[FI-MOM] teams.getActiveSpeaker error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    // aria-label selectors detect panel container quickly on New Teams even when data-tid/testid changed;
    // MutationObserver in index.js handles participant rendering after panel appears
    return [
      '[data-tid="roster-participant"]',
      '[data-tid*="participant-item"]',
      '[data-tid*="roster"] [role="listitem"]',
      '[data-testid*="participant" i]',
      '[data-testid*="roster-item" i]',
      '[data-testid*="roster" i]',
      '[data-tid*="roster" i]',
      '[aria-label*="People" i]:not(button):not([role="button"])',
      '[aria-label*="Participants" i]:not(button):not([role="button"])',
    ].join(', ');
  },
};

function extractTeamsName(el) {
  if (!el) return null;

  const scope = el.closest?.('[data-tid*="participant"], [data-tid*="roster"], [aria-label]') || el;
  const nameEl =
    scope.querySelector?.('[data-tid="roster-participant-name"]') ||
    scope.querySelector?.('[data-tid*="participant-name"]') ||
    scope.querySelector?.('[data-tid*="name"]');

  return cleanTeamsName(nameEl?.innerText || nameEl?.textContent || scope.getAttribute?.('aria-label') || scope.innerText || scope.textContent);
}

function cleanTeamsName(value) {
  const stripped = String(value || '')
    .replace(/\bis speaking\b/gi, '')
    .replace(/\bspeaking\b/gi, '')
    .replace(/\borganizer\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return null;
  return window.FiMom.nameUtils.dedupeRepeatedName(stripped) || null;
}

function cleanTeamsParticipantName(value) {
  const stripped = String(value || '')
    .replace(/\bis speaking\b/gi, '')
    .replace(/\bspeaking\b/gi, '')
    .replace(/\b(organizer|presenter|muted|unmuted)\b/gi, '')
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
  if (/^(you|people|chat|participants|more|leave|microphone|camera)$/i.test(name)) return false;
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
