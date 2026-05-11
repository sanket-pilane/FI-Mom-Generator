// FI MOM — Content script orchestrator
(function () {
  'use strict';

  if (window.__fiMomInitialized) return;
  window.__fiMomInitialized = true;

  const ns = window.FiMom;
  if (!ns || !ns.scrapers) {
    console.error('[FI-MOM] Namespace missing — check script load order in manifest.');
    return;
  }

  // Extension context is invalidated when the extension is reloaded/updated
  // while the content script is still alive on the page.
  function isContextAlive() {
    try {
      return !!chrome.runtime?.id;
    } catch (_) {
      return false;
    }
  }

  const PLATFORM_MAP = {
    'meet.google.com':     ns.scrapers.googleMeet,
    'zoom.us':             ns.scrapers.zoom,
    'app.zoom.us':         ns.scrapers.zoom,
    'meeting.zoho.com':    ns.scrapers.zohoMeeting,
    'meeting.zoho.in':     ns.scrapers.zohoMeeting,
    'zohomeetings.com':    ns.scrapers.zohoMeeting,
    'teams.microsoft.com': ns.scrapers.teams,
    'teams.live.com':      ns.scrapers.teams,
  };

  function detectScraper() {
    const host = location.hostname;
    if (PLATFORM_MAP[host]) return PLATFORM_MAP[host];
    if (host.endsWith('.webex.com') && location.pathname.includes('/meet')) {
      return ns.scrapers.webex;
    }
    return null;
  }

  function buildPayload(scraper) {
    return {
      platform:   scraper.platform,
      meetingUrl: location.href,
      meetingId:  scraper.getMeetingId(location.href),
      host:       scraper.getHost(),
      members:    scraper.getMembers(),
      detectedAt: new Date().toISOString(),
      tabId:      null,
    };
  }

  function memberHash(members) {
    return members.map(m => m.name).sort().join('|');
  }

  async function init() {
    const scraper = detectScraper();
    if (!scraper) {
      console.log('[FI-MOM] Unrecognised platform, skipping.');
      return;
    }

    console.log('[FI-MOM] Platform:', scraper.platform);

    // ── Step 1: Fire detection IMMEDIATELY with URL-only data ────────────────
    if (!isContextAlive()) return;

    const earlyPayload = {
      platform:   scraper.platform,
      meetingUrl: location.href,
      meetingId:  scraper.getMeetingId(location.href),
      host:       null,
      members:    [],
      detectedAt: new Date().toISOString(),
      tabId:      null,
    };

    ns.sendMeetingDetected(earlyPayload);
    ns.showBanner(earlyPayload);
    console.log('[FI-MOM] Meeting detected (early). meetingId:', earlyPayload.meetingId);

    // ── Step 2: Wait for participant panel, then enrich ──────────────────────
    let lastHash = '';
    const panelSelector = scraper.getParticipantPanelSelector();
    const panelEl = await ns.waitFor(panelSelector, 30000);

    if (panelEl) {
      if (!isContextAlive()) return;
      try {
        const enriched = buildPayload(scraper);
        lastHash = memberHash(enriched.members);
        if (enriched.members.length > 0 || enriched.host) {
          ns.sendScrapeUpdate(enriched);
          ns.updateBanner(enriched);
          console.log('[FI-MOM] Enriched. members:', enriched.members.length);
        }
      } catch (err) {
        console.error('[FI-MOM] Enrich error:', err);
      }
    } else {
      console.log('[FI-MOM] Participant panel not found within 30s.');
    }

    // ── Step 3: MutationObserver for join/leave updates ──────────────────────
    const observeTarget = panelEl
      ? (panelEl.closest('[role="dialog"]') || panelEl.parentElement || document.body)
      : document.body;

    let debounceTimer = null;

    const observer = new MutationObserver(() => {
      // Stop immediately if extension was reloaded — no further sends possible
      if (!isContextAlive()) {
        observer.disconnect();
        clearTimeout(debounceTimer);
        return;
      }

      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!isContextAlive()) {
          observer.disconnect();
          return;
        }

        try {
          const payload = buildPayload(scraper);
          const hash = memberHash(payload.members);
          if (hash === lastHash) return;
          lastHash = hash;
          ns.sendScrapeUpdate(payload);
          console.log('[FI-MOM] Member list updated. members:', payload.members.length);
        } catch (err) {
          if (err?.message?.includes('Extension context invalidated')) {
            observer.disconnect();
            return;
          }
          console.error('[FI-MOM] Re-scrape error:', err);
        }
      }, 2000);
    });

    observer.observe(observeTarget, { childList: true, subtree: true });
  }

  init();
})();
