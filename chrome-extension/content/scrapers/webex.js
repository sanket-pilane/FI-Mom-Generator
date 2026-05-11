// FI MOM — Webex Web scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.webex = {
  platform: 'webex',

  getMeetingId(url) {
    // https://company.webex.com/meet/meetingId
    const meetMatch = url.match(/\/meet\/([^/?#]+)/);
    if (meetMatch) return meetMatch[1];
    // https://webex.com/webappng/sites/.../meeting/...
    const meetingMatch = url.match(/\/meeting\/([^/?#]+)/);
    if (meetingMatch) return meetingMatch[1];
    // Last path segment fallback
    const segments = url.split('/').filter(s => s && !s.includes('.'));
    return segments.length ? segments[segments.length - 1].split('?')[0] : null;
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
      ];

      for (const sel of SELECTORS) {
        const els = document.querySelectorAll(sel);
        if (!els.length) continue;

        els.forEach(el => {
          const name = (el.innerText || el.textContent || '').trim();
          const email = el.getAttribute('data-email') || null;

          if (name && !seen.has(name)) {
            seen.add(name);
            members.push({ name, email });
          }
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
        const name = (el.innerText || el.textContent || '').trim();
        if (name) return name;
      }
    } catch (err) {
      console.error('[FI-MOM] webex.getHost error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    return '.rosterlist-name, .wx-roster-participant, [class*="roster-participant"]';
  },
};
