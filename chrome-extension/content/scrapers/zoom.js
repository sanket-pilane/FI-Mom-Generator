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

  getMembers() {
    const members = [];
    const seen = new Set();

    try {
      // Try primary selector, then fallback variants
      let items = document.querySelectorAll('.participants-item');
      if (!items.length) {
        items = document.querySelectorAll('[class*="participants-item__item"]');
      }
      if (!items.length) {
        items = document.querySelectorAll('[data-id][class*="participant"]');
      }

      items.forEach(el => {
        const nameEl =
          el.querySelector('.participants-item__display-name') ||
          el.querySelector('[class*="display-name"]') ||
          el.querySelector('[class*="participant-name"]');

        const name = nameEl
          ? (nameEl.innerText || nameEl.textContent || '').trim()
          : null;

        if (name && !seen.has(name)) {
          seen.add(name);
          // Zoom web client doesn't expose emails in the DOM
          members.push({ name, email: null });
        }
      });
    } catch (err) {
      console.error('[FI-MOM] zoom.getMembers error:', err);
    }

    return members;
  },

  getHost() {
    try {
      const items = document.querySelectorAll('.participants-item, [class*="participants-item"]');
      for (const el of items) {
        const hasHostBadge =
          el.querySelector('[aria-label*="host" i]') ||
          el.querySelector('[class*="host-badge"]') ||
          el.querySelector('[class*="co-host"]');

        if (hasHostBadge) {
          const nameEl =
            el.querySelector('.participants-item__display-name') ||
            el.querySelector('[class*="display-name"]');
          if (nameEl) return nameEl.innerText.trim();
        }

        // Fallback: aria-label on the container itself
        const label = el.getAttribute('aria-label') || '';
        if (/\bhost\b/i.test(label) && !/co-host/i.test(label)) {
          const nameEl = el.querySelector('[class*="display-name"]');
          if (nameEl) return nameEl.innerText.trim();
        }
      }
    } catch (err) {
      console.error('[FI-MOM] zoom.getHost error:', err);
    }
    return null;
  },

  getParticipantPanelSelector() {
    return '.participants-item, [class*="participants-item"]';
  },
};
