// FI MOM — Google Meet scraper
window.FiMom = window.FiMom || {};
window.FiMom.scrapers = window.FiMom.scrapers || {};

window.FiMom.scrapers.googleMeet = {
  platform: 'google-meet',

  getMeetingId(url) {
    // https://meet.google.com/abc-defg-hij
    const match = url.match(/meet\.google\.com\/([a-z0-9-]{5,})/i);
    return match ? match[1] : null;
  },

  getMembers() {
    const members = [];
    const seen = new Set();

    try {
      const participantEls = document.querySelectorAll('[data-participant-id]');

      participantEls.forEach(el => {
        let name = null;

        // Try data-display-name child element
        const nameEl = el.querySelector('[data-display-name]');
        if (nameEl) {
          name = nameEl.getAttribute('data-display-name') || nameEl.innerText.trim();
        }

        // Fallback: aria-label on container (strip role suffixes)
        if (!name) {
          const label = el.getAttribute('aria-label') || '';
          name = label
            .replace(/\(you\)/gi, '')
            .replace(/meeting host/gi, '')
            .replace(/\(host\)/gi, '')
            .trim();
        }

        // Fallback: first span innerText
        if (!name) {
          const span = el.querySelector('span');
          if (span) name = span.innerText.trim();
        }

        if (name && !seen.has(name)) {
          seen.add(name);
          members.push({ name, email: null });
        }
      });

      // Emails: visible in tooltip/hover-card popups — scan what's currently in DOM
      const tooltipEls = document.querySelectorAll('[data-tooltip-id], [role="tooltip"], [jsname]');
      tooltipEls.forEach(el => {
        const text = el.innerText || '';
        const emailMatch = text.match(/[\w.+%-]+@[\w.-]+\.[a-zA-Z]{2,}/);
        if (emailMatch) {
          const email = emailMatch[0];
          // Associate with first member that has no email (best-effort)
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
          if (nameEl) return nameEl.getAttribute('data-display-name') || nameEl.innerText.trim();
          return label
            .replace(/\(you\)/gi, '')
            .replace(/meeting host/gi, '')
            .replace(/\(host\)/gi, '')
            .trim() || null;
        }
      }
    } catch (err) {
      console.error('[FI-MOM] googleMeet.getHost error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    return '[data-participant-id]';
  },
};
