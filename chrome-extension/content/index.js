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
    return members.map(m => `${m.name}:${m.email || ''}`).sort().join('|');
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function openParticipantPanel(scraper) {
    if (typeof scraper.openParticipantPanel !== 'function') return;
    try {
      if (scraper.openParticipantPanel()) await sleep(1200);
    } catch (err) {
      console.error('[FI-MOM] openParticipantPanel error:', err);
    }
  }

  function cleanSpeakerName(name) {
    const stripped = String(name || '')
      .replace(/\b(you|me)\b/gi, '')
      .replace(/\b(host|co-host|organizer|presenter)\b/gi, '')
      .replace(/\bis speaking\b/gi, '')
      .replace(/\bspeaking\b/gi, '')
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return window.FiMom?.nameUtils?.dedupeRepeatedName(stripped) || stripped;
  }

  function buildActiveSpeakerPayload(scraper, speakerName) {
    return {
      platform: scraper.platform,
      meetingUrl: location.href,
      meetingId: scraper.getMeetingId(location.href),
      speakerName,
      detectedAt: new Date().toISOString(),
      tabId: null,
    };
  }

  function startActiveSpeakerPolling(scraper) {
    if (typeof scraper.getActiveSpeaker !== 'function') return;

    let lastSentName = '';
    let lastSentAt = 0;

    const poll = () => {
      if (!isContextAlive()) return;

      try {
        const speakerName = cleanSpeakerName(scraper.getActiveSpeaker());
        if (!speakerName || speakerName.length < 2) return;

        const now = Date.now();
        if (speakerName === lastSentName && now - lastSentAt < 1500) return;

        lastSentName = speakerName;
        lastSentAt = now;
        ns.sendActiveSpeaker(buildActiveSpeakerPayload(scraper, speakerName));
      } catch (err) {
        console.error('[FI-MOM] Active speaker poll error:', err);
      }
    };

    poll();
    const interval = setInterval(() => {
      if (!isContextAlive()) {
        clearInterval(interval);
        return;
      }
      poll();
    }, 500);
  }

  let meetingFlowStarted = false;

  function watchUrlForMeetingStart(scraper) {
    let lastUrl = location.href;
    const checkInterval = setInterval(() => {
      if (!isContextAlive()) { clearInterval(checkInterval); return; }
      if (meetingFlowStarted) { clearInterval(checkInterval); return; }
      if (location.href === lastUrl) return;
      lastUrl = location.href;
      const id = scraper.getMeetingId(location.href);
      if (id) {
        clearInterval(checkInterval);
        init();
      }
    }, 1500);
  }

  async function init() {
    if (meetingFlowStarted) return;
    const scraper = detectScraper();
    if (!scraper) {
      console.log('[FI-MOM] Unrecognised platform, skipping.');
      return;
    }

    console.log('[FI-MOM] Platform:', scraper.platform);

    // Skip detection if URL has no actual meeting ID (e.g. meet.google.com home,
    // teams.microsoft.com landing). Re-check on history changes for SPA navigation.
    const initialMeetingId = scraper.getMeetingId(location.href);
    if (!initialMeetingId) {
      console.log('[FI-MOM] No meeting ID in URL, skipping detection. URL:', location.href);
      watchUrlForMeetingStart(scraper);
      return;
    }

    meetingFlowStarted = true;

    // Inject floating AI chat + notes widget once we are confident this is a real meeting.
    try {
      window.FiMom.injectAiChatWidget?.({
        platform: scraper.platform,
        meetingId: initialMeetingId,
      });
    } catch (err) {
      console.error('[FI-MOM] Widget injection failed:', err);
    }

    startActiveSpeakerPolling(scraper);

    // ── Step 1: Fire detection IMMEDIATELY with URL-only data ────────────────
    if (!isContextAlive()) return;

    const earlyPayload = {
      platform:   scraper.platform,
      meetingUrl: location.href,
      meetingId:  initialMeetingId,
      host:       null,
      members:    [],
      detectedAt: new Date().toISOString(),
      tabId:      null,
    };

    ns.sendMeetingDetected(earlyPayload);
    ns.showBanner(earlyPayload);
    console.log('[FI-MOM] Meeting detected (early). meetingId:', earlyPayload.meetingId);
    await openParticipantPanel(scraper);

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
      try {
        const fallback = buildPayload(scraper);
        lastHash = memberHash(fallback.members);
        if (fallback.members.length > 0 || fallback.host) {
          ns.sendScrapeUpdate(fallback);
          ns.updateBanner(fallback);
          console.log('[FI-MOM] Fallback scrape. members:', fallback.members.length);
        }
      } catch (err) {
        console.error('[FI-MOM] Fallback scrape error:', err);
      }
    }

    // ── Step 3: MutationObserver for join/leave updates ──────────────────────
    // Always observe document.body — roster panel and video grid live in
    // separate DOM trees on Meet/Teams/Zoom, so a narrow target misses late-joiners.
    const observeTarget = document.body;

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
