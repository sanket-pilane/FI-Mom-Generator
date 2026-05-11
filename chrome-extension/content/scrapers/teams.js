// FI MOM — Microsoft Teams Web scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.teams = {
  platform: 'teams',

  getMeetingId(url) {
    try {
      // meetingId query param (common in join links)
      const u = new URL(url);
      const param = u.searchParams.get('meetingId') || u.searchParams.get('meeting_id');
      if (param) return param;

      // Thread ID in fragment: #/meetings/.../<threadId>
      const fragMatch = url.match(/\/meetings\/[^/]+\/([A-Za-z0-9%_=-]{10,})/);
      if (fragMatch) return decodeURIComponent(fragMatch[1]);

      // Last non-empty path segment
      const segments = u.pathname.split('/').filter(Boolean);
      return segments.length ? segments[segments.length - 1] : null;
    } catch {
      return null;
    }
  },

  getMembers() {
    const members = [];
    const seen = new Set();

    try {
      const participantEls = document.querySelectorAll(
        '[data-tid="roster-participant"], [data-tid*="participant-item"]'
      );

      participantEls.forEach(el => {
        const nameEl =
          el.querySelector('[data-tid="roster-participant-name"]') ||
          el.querySelector('[data-tid*="participant-name"]') ||
          el.querySelector('[data-tid*="name"]');

        const name = nameEl
          ? (nameEl.innerText || nameEl.textContent || '').trim()
          : null;

        // Try to extract UPN/email from data-object-id
        let email = null;
        const objectId = el.getAttribute('data-object-id') || '';
        if (objectId.includes('@')) {
          email = objectId;
        }

        if (name && !seen.has(name)) {
          seen.add(name);
          members.push({ name, email });
        }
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
          if (nameEl) return (nameEl.innerText || '').trim() || null;
        }
      }
    } catch (err) {
      console.error('[FI-MOM] teams.getHost error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    return '[data-tid="roster-participant"], [data-tid*="participant-item"]';
  },
};
