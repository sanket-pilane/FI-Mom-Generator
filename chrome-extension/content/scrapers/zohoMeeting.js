// FI MOM — Zoho Meeting scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.zohoMeeting = {
  platform: 'zoho-meeting',

  getMeetingId(url) {
    // https://meeting.zoho.com/meeting/join/123456789
    const joinMatch = url.match(/\/meeting\/(?:join|view|session)\/([^/?#]+)/);
    if (joinMatch) return joinMatch[1];
    // Fallback: last meaningful path segment
    const segments = url.split('/').filter(Boolean);
    return segments.length ? segments[segments.length - 1].split('?')[0] : null;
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
        : document.querySelectorAll('.attendee-name, [class*="attendee-name"], [class*="participant-name"]');

      items.forEach(el => {
        let name = (el.innerText || el.textContent || '')
          .replace(/\(Host\)/gi, '')
          .replace(/\(Co-Host\)/gi, '')
          .replace(/\s*\(.*?\)\s*/g, '')
          .trim();

        const email = el.getAttribute('data-email') || null;

        if (name && !seen.has(name)) {
          seen.add(name);
          members.push({ name, email });
        }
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
          return text
            .replace(/\(Host\)/gi, '')
            .replace(/\s*\(.*?\)\s*/g, '')
            .trim() || null;
        }
      }
    } catch (err) {
      console.error('[FI-MOM] zohoMeeting.getHost error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    return '#participantList, .participant-list, .attendee-name, [class*="attendee-list"]';
  },
};
