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
    if (document.querySelector('[data-tid="roster-participant"], [data-tid*="participant-item"]')) return false;
    return clickFirstVisible([
      '[data-tid*="roster-button" i]',
      '[aria-label*="People" i]',
      '[aria-label*="Participants" i]',
      'button[title*="People" i]',
      'button[title*="Participants" i]',
    ]);
  },

  getMembers() {
    const members = [];
    const seen = new Set();

    try {
      const participantEls = document.querySelectorAll(
        '[data-tid="roster-participant"], [data-tid*="participant-item"], [data-tid*="roster"] [role="listitem"], [role="listitem"][aria-label]'
      );

      participantEls.forEach(el => {
        const nameEl =
          el.querySelector('[data-tid="roster-participant-name"]') ||
          el.querySelector('[data-tid*="participant-name"]') ||
          el.querySelector('[data-tid*="name"]');

        const rawName = nameEl
          ? (nameEl.innerText || nameEl.textContent || '')
          : (el.getAttribute('aria-label') || el.innerText || el.textContent || '');
        const name = cleanTeamsParticipantName(rawName);
        if (!isValidPersonName(name)) return;

        const text = el.innerText || el.textContent || el.getAttribute('aria-label') || '';
        const email = extractEmail(el.getAttribute('data-object-id') || text);

        const key = window.FiMom.nameUtils.normalizeNameKey(name);
        if (!key || seen.has(key)) return;
        seen.add(key);
        members.push({ name, email });
      });
    } catch (err) {
      console.error('[FI-MOM] teams.getMembers error:', err);
    }

    return members;
  },

  getHost() {
    try {
      const participantEls = document.querySelectorAll(
        '[data-tid="roster-participant"], [data-tid*="participant-item"]'
      );

      for (const el of participantEls) {
        const roleEl =
          el.querySelector('[data-tid="roster-participant-role"]') ||
          el.querySelector('[data-tid*="role"]');

        if (roleEl && /organizer/i.test(roleEl.innerText || '')) {
          const nameEl =
            el.querySelector('[data-tid="roster-participant-name"]') ||
            el.querySelector('[data-tid*="name"]');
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
    return '[data-tid="roster-participant"], [data-tid*="participant-item"], [data-tid*="roster"] [role="listitem"], [role="listitem"][aria-label]';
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
