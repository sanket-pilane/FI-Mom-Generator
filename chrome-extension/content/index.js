// FI MOM — Content script orchestrator
// Runs last (manifest load order). All scrapers + utils already defined on window.FiMom.
(function () {
  'use strict';

  // Prevent re-init on SPA soft navigations within the same page lifecycle
  if (window.__fiMomInitialized) return;
  window.__fiMomInitialized = true;

  const ns = window.FiMom;
  if (!ns || !ns.scrapers) {
    console.error('[FI-MOM] Namespace missing — check script load order in manifest.');
    return;
  }

  const PLATFORM_MAP = {
    'meet.google.com': ns.scrapers.googleMeet,
    'zoom.us': ns.scrapers.zoom,
    'meeting.zoho.com': ns.scrapers.zohoMeeting,
    'meeting.zoho.in': ns.scrapers.zohoMeeting,
    'teams.microsoft.com': ns.scrapers.teams,
    'teams.live.com': ns.scrapers.teams,
  };

  function detectScraper() {
    const host = location.hostname;
    if (PLATFORM_MAP[host]) return PLATFORM_MAP[host];
    // Webex: any subdomain of webex.com with /meet/ path
    if (host.endsWith('.webex.com') && location.pathname.includes('/meet')) {
      return ns.scrapers.webex;
    }
    return null;
  }

  function buildPayload(scraper) {
    return {
      platform: scraper.platform,
      meetingUrl: location.href,
      meetingId: scraper.getMeetingId(location.href),
      host: scraper.getHost(),
      members: scraper.getMembers(),
      detectedAt: new Date().toISOString(),
      tabId: null, // service worker fills this from sender.tab.id
    };
  }

  function memberHash(members) {
    return members
      .map(m => m.name)
      .sort()
      .join('|');
  }

  async function init() {
    const scraper = detectScraper();
    if (!scraper) {
      console.log('[FI-MOM] Unrecognised meeting platform, skipping.');
      return;
    }

    console.log('[FI-MOM] Platform detected:', scraper.platform);

    // Wait for participant panel — gracefully continue if it never appears
    const panelSelector = scraper.getParticipantPanelSelector();
    const panelEl = await ns.waitFor(panelSelector, 20000);

    if (!panelEl) {
      console.log('[FI-MOM] Participant panel not found within 20s — sending with empty members.');
    }

    // Initial scrape + send
    let lastHash = '';
    try {
      const payload = buildPayload(scraper);
      lastHash = memberHash(payload.members);
      ns.sendMeetingDetected(payload);
      console.log('[FI-MOM] Meeting detected sent. meetingId:', payload.meetingId, 'members:', payload.members.length);
    } catch (err) {
      console.error('[FI-MOM] Initial scrape error:', err);
    }

    // Watch for participant list changes (people joining/leaving)
    // Observe broadest stable ancestor to catch panel appearing after initial load
    const observeTarget = panelEl
      ? (panelEl.closest('[role="dialog"]') || panelEl.parentElement || document.body)
      : document.body;

    let debounceTimer = null;

    const observer = new MutationObserver(() => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        try {
          const payload = buildPayload(scraper);
          const hash = memberHash(payload.members);

          if (hash === lastHash) return; // No change in member names
          lastHash = hash;

          ns.sendScrapeUpdate(payload);
          console.log('[FI-MOM] Member list updated. members:', payload.members.length);
        } catch (err) {
          console.error('[FI-MOM] Re-scrape error:', err);
        }
      }, 2000);
    });

    observer.observe(observeTarget, {
      childList: true,
      subtree: true,
    });
  }

  init();
})();
