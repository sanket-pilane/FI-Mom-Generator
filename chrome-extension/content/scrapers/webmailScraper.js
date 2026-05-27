// FI MOM — Webmail Scraper (Gmail & Zoho Mail)
(function () {
  console.log('[FI-MOM] Webmail scraper loaded.');

  // Default built-in meeting domains
  const DEFAULT_DOMAINS = [
    { name: 'google-meet', regex: 'meet\\.google\\.com\\/[a-z0-9-]+', enabled: true },
    { name: 'zoom', regex: '(?:[a-z0-9-]+\\.)?zoom\\.us\\/(?:j|wc|s)\\/\\d+', enabled: true },
    { name: 'zoho-meeting', regex: '(?:[a-z0-9-]+\\.)?(?:meeting\\.zoho|zohomeetings?)\\.(?:com|in)\\/meeting\\/(?:register|join|status)\\?key=[a-zA-Z0-9%_-]+', enabled: true },
    { name: 'teams', regex: '(?:teams\\.microsoft\\.com\\/l\\/meetup-join\\/[a-zA-Z0-9%_\\-\\.\\/]+|teams\\.live\\.com\\/meet\\/\\d+)', enabled: true },
    { name: 'webex', regex: '[^/]+\\.webex\\.com\\/meet\\/[a-zA-Z0-9%__-]+', enabled: true }
  ];

  let lastProcessedEmailId = null;
  const processedInboxIds = new Set();
  let scanStats = { totalScans: 0, emailsChecked: 0, meetingsFound: 0, lastScanAt: null, lastResult: null };

  // Load custom domains from extension storage, merged with defaults
  let activeDomains = [];

  async function loadDomains() {
    try {
      const stored = await chrome.storage.local.get(['fiMomMeetingDomains']);
      const custom = stored?.fiMomMeetingDomains || [];

      // Merge defaults with custom — custom overrides built-in enabled state
      const byName = new Map();
      for (const d of DEFAULT_DOMAINS) {
        byName.set(d.name, { ...d });
      }
      for (const d of custom) {
        if (byName.has(d.name)) {
          byName.get(d.name).enabled = d.enabled !== false;
          if (d.regex) byName.get(d.name).regex = d.regex;
        } else {
          byName.set(d.name, { ...d, enabled: d.enabled !== false });
        }
      }

      activeDomains = Array.from(byName.values())
        .filter(d => d.enabled)
        .map(d => ({ name: d.name, regex: new RegExp(d.regex, 'i') }));
    } catch (err) {
      console.warn('[FI-MOM] Failed to load domains, using defaults:', err);
      activeDomains = DEFAULT_DOMAINS.map(d => ({ name: d.name, regex: new RegExp(d.regex, 'i') }));
    }
  }

  // Listen for domain config changes in real time
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.fiMomMeetingDomains) {
      loadDomains();
    }
  });

  function reportScanStatus(result) {
    scanStats.totalScans++;
    scanStats.lastScanAt = new Date().toISOString();
    scanStats.lastResult = result;

    if (result.type === 'checked') scanStats.emailsChecked++;
    if (result.type === 'found') scanStats.meetingsFound++;

    const payload = {
      ...scanStats,
      hostname: location.hostname,
      lastResult: result,
    };

    // 1. Storage write fallback
    try {
      chrome.storage.session.set({ fiMomScanStatus: payload });
    } catch (_) {}

    // 2. Message sending (highly reliable in MV3 content scripts)
    try {
      chrome.runtime.sendMessage({
        type: 'EMAIL_SCAN_STATUS',
        status: payload
      });
    } catch (_) {}
  }

  // Run DOM check every 2.5 seconds
  loadDomains().then(() => {
    setInterval(runScrapers, 2500);
    // Also run immediately
    runScrapers();
  });

  function runScrapers() {
    checkOpenedEmail();
    checkInboxList();
  }

  function checkOpenedEmail() {
    try {
      if (location.hostname.includes('mail.google.com')) {
        scrapeGmail();
      } else if (location.hostname.includes('mail.zoho')) {
        scrapeZohoMail();
      }
    } catch (err) {
      console.error('[FI-MOM] Scrape check error:', err);
      reportScanStatus({ type: 'error', message: err.message });
    }
  }

  function checkInboxList() {
    try {
      if (location.hostname.includes('mail.google.com')) {
        scanGmailInbox();
      } else if (location.hostname.includes('mail.zoho')) {
        scanZohoMailInbox();
      }
    } catch (err) {
      console.error('[FI-MOM] Inbox scan check error:', err);
    }
  }

  function scrapeGmail() {
    // Gmail opened email subject selector
    const subjectEl = document.querySelector('h2.hP');
    if (!subjectEl) {
      return; // Do not report status or idle if no email is open
    }

    const subject = subjectEl.innerText.trim();
    if (!subject) return;

    // Skip if the meeting invitation is cancelled
    const messageBodies = document.querySelectorAll('.a3s');
    if (messageBodies.length === 0) return;

    const activeBodyEl = messageBodies[messageBodies.length - 1];
    const bodyText = activeBodyEl.innerText || '';
    const bodyHtml = activeBodyEl.innerHTML || '';

    // Check cancellation
    if (isMeetingCancelled(subject, bodyText)) {
      return;
    }

    // Parse sender/organizer details first
    const senderEl = document.querySelector('span.gD');
    let organizerEmail = '';
    let organizerName = '';
    if (senderEl) {
      const emailAttr = senderEl.getAttribute('email') || '';
      const textVal = senderEl.innerText || '';
      const foundEmails = extractEmails(`${emailAttr} ${textVal}`);
      organizerEmail = foundEmails[0] || emailAttr || textVal;
      organizerName = textVal.split('<')[0].trim();
    }

    // Try to extract meeting details first (checks links, DOM, reconstructs)
    let meetingDetails = extractMeetingDetails(activeBodyEl, bodyText, bodyHtml, organizerEmail, subject);
    
    // If no explicit meeting details, check if it contains meeting platform sender or keywords
    if (!meetingDetails) {
      if (!checkIfMeetingEmail(bodyText, subject, organizerEmail)) {
        return; // Skip normal emails entirely
      }
      return; // Flagged as meeting but no links found
    }

    // De-duplicate by hashing the subject and body length
    const emailId = `${subject}-${bodyText.length}`;
    if (emailId === lastProcessedEmailId) return;

    // Scrape received email timestamp from Gmail UI
    const timeEl = document.querySelector('span.g3') || document.querySelector('.gE span') || document.querySelector('.g3');
    const emailDateText = timeEl ? timeEl.getAttribute('title') || timeEl.innerText || '' : '';

    // Parse timing details (use combined subject and body for date scanning, plus received timestamp)
    const combinedText = `${subject}\n\n${bodyText}`;
    const timing = parseDateAndTime(combinedText, emailDateText);
    if (!timing.isToday) {
      return; // Skip reporting if the meeting is not today!
    }

    lastProcessedEmailId = emailId;
    console.log('[FI-MOM] Gmail scraper matched today\'s meeting:', subject);

    // Get the containing card element scope in Gmail thread
    const scopeEl = activeBodyEl.closest('.adn') || activeBodyEl;
    const attendees = parseAttendeesFromHeaders(scopeEl, organizerEmail);

    const payload = {
      title: subject,
      description: bodyText.slice(0, 1000), // Excerpt of body
      startTime: timing.startTime.toISOString(),
      meetingLink: meetingDetails.link,
      platform: meetingDetails.platform,
      organizer: organizerEmail ? `${organizerName} <${organizerEmail}>` : null,
      attendees: attendees
    };

    reportScanStatus({
      type: 'found',
      message: `Found meeting: "${subject}"`,
      subject,
      platform: meetingDetails.platform,
      startTime: timing.startTime.toISOString(),
      attendeeCount: attendees.length,
    });

    if (window.FiMom && typeof window.FiMom.sendScheduledMeeting === 'function') {
      window.FiMom.sendScheduledMeeting(payload);
    } else {
      chrome.runtime.sendMessage({ type: 'SCHEDULED_MEETING_DETECTED', payload });
    }
  }

  function scrapeZohoMail() {
    // Zoho Mail opened email subject selectors (with robust fallbacks)
    const subjectEl = document.querySelector('.zmlSubject') || 
                      document.querySelector('.zmRead h1') || 
                      document.querySelector('.zmSubject') || 
                      document.querySelector('[id^="subject_"]');
    if (!subjectEl) {
      return;
    }

    const subject = subjectEl.innerText.trim();
    if (!subject) return;

    // Zoho Mail message body selector. Fixed NodeList logical bug.
    let messageBodies = document.querySelectorAll('.zmlBody');
    if (messageBodies.length === 0) {
      messageBodies = document.querySelectorAll('.zmReadBody');
    }
    if (messageBodies.length === 0) {
      messageBodies = document.querySelectorAll('[id^="mailBody_"]');
    }
    if (messageBodies.length === 0) return;

    const activeBodyEl = messageBodies[messageBodies.length - 1];
    const bodyText = activeBodyEl.innerText || '';
    const bodyHtml = activeBodyEl.innerHTML || '';

    // Skip if the meeting invitation is cancelled
    if (isMeetingCancelled(subject, bodyText)) {
      return;
    }

    // Sender details in Zoho (robust parsing)
    const senderEl = document.querySelector('.zmlSender') || 
                     document.querySelector('.zmReadFrom') || 
                     document.querySelector('.zmSender');
    let organizerEmail = '';
    let organizerText = '';
    if (senderEl) {
      const titleAttr = senderEl.getAttribute('title') || '';
      const emailAttr = senderEl.getAttribute('email') || '';
      organizerText = senderEl.innerText || '';
      const foundEmails = extractEmails(`${titleAttr} ${emailAttr} ${organizerText}`);
      organizerEmail = foundEmails[0] || emailAttr || titleAttr || organizerText;
    }

    // Try to extract meeting details first
    let meetingDetails = extractMeetingDetails(activeBodyEl, bodyText, bodyHtml, organizerEmail, subject);
    
    // If no explicit meeting details, check if it contains meeting platform sender or keywords
    if (!meetingDetails) {
      if (!checkIfMeetingEmail(bodyText, subject, organizerEmail)) {
        return; // Skip normal emails entirely
      }
      return;
    }

    const emailId = `${subject}-${bodyText.length}`;
    if (emailId === lastProcessedEmailId) return;

    // Scrape received email timestamp from Zoho Mail UI
    const timeEl = document.querySelector('.zmReadDate') || document.querySelector('.zmlDate') || document.querySelector('.zmReadTime');
    const emailDateText = timeEl ? timeEl.getAttribute('title') || timeEl.innerText || '' : '';

    // Parse timing (combined subject and body, plus received timestamp)
    const combinedText = `${subject}\n\n${bodyText}`;
    const timing = parseDateAndTime(combinedText, emailDateText);
    if (!timing.isToday) {
      return; // Skip if not today!
    }

    lastProcessedEmailId = emailId;
    console.log('[FI-MOM] Zoho Mail scraper matched today\'s meeting:', subject);

    // Get active Zoho message element card scope
    const scopeEl = activeBodyEl.closest('.zmRead') || activeBodyEl.closest('.zmlReadContainer') || activeBodyEl;
    const attendees = parseAttendeesFromHeaders(scopeEl, organizerEmail);

    const payload = {
      title: subject,
      description: bodyText.slice(0, 1000),
      startTime: timing.startTime.toISOString(),
      meetingLink: meetingDetails.link,
      platform: meetingDetails.platform,
      organizer: organizerText || organizerEmail || null,
      attendees: attendees
    };

    reportScanStatus({
      type: 'found',
      message: `Found meeting: "${subject}"`,
      subject,
      platform: meetingDetails.platform,
      startTime: timing.startTime.toISOString(),
      attendeeCount: attendees.length,
    });

    if (window.FiMom && typeof window.FiMom.sendScheduledMeeting === 'function') {
      window.FiMom.sendScheduledMeeting(payload);
    } else {
      chrome.runtime.sendMessage({ type: 'SCHEDULED_MEETING_DETECTED', payload });
    }
  }

  function extractMeetingDetails(bodyEl, text, html, senderEmail = '', subject = '') {
    // 1. Check all links in DOM
    const links = bodyEl ? bodyEl.querySelectorAll('a') : [];
    for (const link of links) {
      const href = link.href || '';
      for (const config of activeDomains) {
        if (config.regex.test(href)) {
          return { platform: config.name, link: href };
        }
      }
    }

    // 2. Fallback to regex matches in text
    for (const config of activeDomains) {
      const match = text.match(config.regex) || html.match(config.regex);
      if (match) {
        let matchedLink = match[0];
        if (!matchedLink.startsWith('http')) {
          matchedLink = `https://${matchedLink}`;
        }
        return { platform: config.name, link: matchedLink };
      }
    }

    // 3. Fallback: Reconstruct from Meeting ID / Meeting Key in text or subject
    // Zoho Meeting
    const zohoKeyMatch = text.match(/(?:Meeting Key|Key|Meeting ID)\s*[:\-]?\s*([0-9]{9,11})/i) ||
                         subject.match(/(?:Meeting Key|Key|Meeting ID)\s*[:\-]?\s*([0-9]{9,11})/i);
    if (zohoKeyMatch) {
      const key = zohoKeyMatch[1];
      let domain = 'meeting.zoho.in';
      if (senderEmail && (senderEmail.includes('zohomeeting.') || senderEmail.includes('zoho.'))) {
        domain = senderEmail.split('@')[1];
      }
      return { platform: 'zoho-meeting', link: `https://${domain}/meeting/join?key=${key}` };
    }

    // Zoom Meeting
    const zoomIdMatch = text.match(/(?:Meeting ID|ID)\s*[:\-]?\s*([0-9\s]{9,13})/i) ||
                        subject.match(/(?:Meeting ID|ID)\s*[:\-]?\s*([0-9\s]{9,13})/i);
    if (zoomIdMatch) {
      const id = zoomIdMatch[1].replace(/\s+/g, '');
      return { platform: 'zoom', link: `https://zoom.us/j/${id}` };
    }

    // Teams Meeting
    const teamsIdMatch = text.match(/(?:Meeting ID|ID)\s*[:\-]?\s*([0-9\s]{10,14})/i) ||
                         subject.match(/(?:Meeting ID|ID)\s*[:\-]?\s*([0-9\s]{10,14})/i);
    if (teamsIdMatch) {
      return { platform: 'teams', link: 'https://teams.microsoft.com/l/meetup-join/' };
    }

    // 4. Fallback: Check if sender domain itself is a meeting platform
    if (senderEmail) {
      const lowerSender = senderEmail.toLowerCase();
      if (lowerSender.includes('zohomeeting.')) {
        const domain = lowerSender.split('@')[1] || 'meeting.zoho.in';
        return { platform: 'zoho-meeting', link: `https://${domain}` };
      }
      if (lowerSender.includes('zoom.us')) {
        return { platform: 'zoom', link: 'https://zoom.us' };
      }
      if (lowerSender.includes('teams.microsoft.com')) {
        return { platform: 'teams', link: 'https://teams.microsoft.com' };
      }
    }

    // 5. Fallback: Check if subject contains platform keyword
    const lowerSubject = subject.toLowerCase();
    if (lowerSubject.includes('zoho meeting') || lowerSubject.includes('zohomeeting')) {
      let domain = 'meeting.zoho.in';
      if (senderEmail && (senderEmail.includes('zohomeeting.') || senderEmail.includes('zoho.'))) {
        domain = senderEmail.split('@')[1];
      }
      return { platform: 'zoho-meeting', link: `https://${domain}` };
    }
    if (lowerSubject.includes('zoom meeting')) {
      return { platform: 'zoom', link: 'https://zoom.us' };
    }
    if (lowerSubject.includes('google meet') || lowerSubject.includes('gmeet')) {
      return { platform: 'google-meet', link: 'https://meet.google.com' };
    }

    return null;
  }

  function parseDateAndTime(text, emailDateText = '') {
    const today = new Date();
    let isToday = false;
    let startTime = new Date();

    // Months translation map
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const currentMonthName = months[today.getMonth()];
    const currentDay = today.getDate();
    const currentYear = today.getFullYear();

    // Check if email text mentions today's date
    const dayRegexStr = `(?:\\b0?${currentDay}\\b)`;
    const monthRegexStr = `(?:\\b${currentMonthName}[a-z]*\\b|\\b0?${today.getMonth() + 1}\\b)`;

    // Regex patterns looking for today's date in text (e.g. "May 26", "26 May", "26/05", "2026-05-26")
    const datePattern1 = new RegExp(`${monthRegexStr}[\\s\\-,.]*${dayRegexStr}`, 'i');
    const datePattern2 = new RegExp(`${dayRegexStr}[\\s\\-,.]*${monthRegexStr}`, 'i');
    const datePattern3 = new RegExp(`${currentYear}[-\\/]0?${today.getMonth() + 1}[-\\/]0?${currentDay}`);
    const datePattern4 = new RegExp(`0?${currentDay}[-\\/]0?${today.getMonth() + 1}[-\\/]${currentYear}`);

    const textLower = text.toLowerCase();
    const emailDateLower = emailDateText.toLowerCase();
    
    // Check if the email contains today's date, "today" keyword, or received email timestamp is today
    if (
      textLower.includes('today') ||
      datePattern1.test(textLower) ||
      datePattern2.test(textLower) ||
      datePattern3.test(textLower) ||
      datePattern4.test(textLower) ||
      emailDateLower.includes('today') ||
      emailDateLower.includes('mins ago') ||
      emailDateLower.includes('hours ago') ||
      emailDateLower.includes('hr ago') ||
      datePattern1.test(emailDateLower) ||
      datePattern2.test(emailDateLower) ||
      datePattern3.test(emailDateLower) ||
      datePattern4.test(emailDateLower) ||
      (/\b\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?\b/.test(emailDateText) && !/[a-zA-Z]{3,}/.test(emailDateLower))
    ) {
      isToday = true;
    }

    // Extract meeting time (e.g. 4:00 PM, 16:30, 4pm)
    const timeRegex = /\b(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)?\b|\b(\d{1,2})\s*(AM|PM|am|pm)\b/g;
    const matches = [...text.matchAll(timeRegex)];
    
    if (matches.length > 0) {
      // Use the first matched time as start time
      const match = matches[0];
      let hours = parseInt(match[1] || match[4]);
      const minutes = parseInt(match[2] || '0');
      const ampm = match[3] || match[5];

      if (ampm) {
        const isPm = ampm.toLowerCase() === 'pm';
        if (isPm && hours < 12) hours += 12;
        if (!isPm && hours === 12) hours = 0;
      }

      startTime.setHours(hours, minutes, 0, 0);
    } else {
      // Default to 1 hour from now if time is not found
      startTime.setTime(today.getTime() + 60 * 60 * 1000);
    }

    return { isToday, startTime };
  }

  function extractEmails(text) {
    const emailRegex = /([a-zA-Z0-9%._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,4})/g;
    return text.match(emailRegex) || [];
  }

  function parseAttendeesFromHeaders(scopeEl, organizerEmail) {
    const attendees = [];
    const seenEmails = new Set();
    if (organizerEmail) seenEmails.add(organizerEmail.toLowerCase().trim());

    // System and default platform emails to ignore
    const ignoredEmails = new Set([
      'abuse@zohocorp.com',
      'noreply@zohomeeting.com',
      'noreply@zohomeeting.in',
      'no-reply@zoom.us',
      'calendar-notification@google.com',
      'mailer-daemon@googlemail.com'
    ]);

    const elements = scopeEl ? scopeEl.querySelectorAll('span[email], a[href^="mailto:"]') : [];
    elements.forEach(el => {
      let email = el.getAttribute('email') || '';
      if (!email && el.getAttribute('href')) {
        email = el.getAttribute('href').replace('mailto:', '').split('?')[0];
      }
      email = email.trim().toLowerCase();
      if (email && !seenEmails.has(email) && email.includes('@')) {
        // Exclude system and bounces emails
        if (
          ignoredEmails.has(email) ||
          email.startsWith('abuse@') ||
          email.startsWith('noreply@') ||
          email.startsWith('no-reply@') ||
          email.startsWith('mailer-daemon@') ||
          email.startsWith('calendar-notification@') ||
          email.endsWith('.zohocorp.com') ||
          email.endsWith('.google.com')
        ) {
          return;
        }

        seenEmails.add(email);
        
        let name = el.innerText || '';
        
        // 1. Split on newline to avoid grid/flex layout text overlays (e.g. "sanpilane1\nParticipant")
        if (name.includes('\n')) {
          name = name.split('\n')[0].trim();
        }
        
        // 2. Remove common trailing role badges case-insensitively
        name = name.replace(/\s+(?:Participant|Organizer|Host|Presenter|Attendee|Guest)\b/gi, '').trim();
        
        if (name.includes('<')) name = name.split('<')[0].trim();
        name = name.trim();
        
        // 3. Skip "me" name or email-like names so we derive from email username prefix
        if (name.toLowerCase() === 'me' || name.includes('@')) {
          name = '';
        }

        if (!name) {
          // Derive name from email username
          const prefix = email.split('@')[0];
          name = prefix
            .replace(/[\._-]/g, ' ')
            .split(/\s+/)
            .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(' ');
        }
        
        attendees.push({ name, email });
      }
    });

    return attendees;
  }

  function checkIfMeetingEmail(text, subject, senderEmail) {
    const combined = `${subject} ${text} ${senderEmail}`.toLowerCase();
    
    // 1. Check if contains any of our active meeting domains/links
    for (const config of activeDomains) {
      if (config.regex.test(text) || config.regex.test(subject)) {
        return true;
      }
    }

    // 2. Check if sender email is a known meeting domain
    if (senderEmail) {
      const semail = senderEmail.toLowerCase();
      if (
        semail.includes('zohomeeting.') ||
        semail.includes('zoom.us') ||
        semail.includes('teams.microsoft.com') ||
        semail.includes('calendar-server.bounces.google.com') ||
        semail.includes('calendar-notification@google.com')
      ) {
        return true;
      }
    }

    // 3. Check if subject or text has clear meeting invite indicators
    if (
      combined.includes('invitation:') ||
      combined.includes('meeting invitation') ||
      combined.includes('scheduled meeting') ||
      combined.includes('zoho meeting') ||
      combined.includes('zoom meeting') ||
      combined.includes('google meet') ||
      combined.includes('teams meeting') ||
      combined.includes('join meeting') ||
      combined.includes('meeting link') ||
      combined.includes('meeting key') ||
      combined.includes('invite') ||
      combined.includes('schedule') ||
      combined.includes('discussion') ||
      combined.includes('sync') ||
      combined.includes('call')
    ) {
      return true;
    }

    return false;
  }

  function scanGmailInbox() {
    const rows = document.querySelectorAll('tr.zA');
    if (rows.length === 0) return;

    rows.forEach(row => {
      try {
        const dateEl = row.querySelector('.xW') || row.querySelector('span.xW') || row.querySelector('[class*="xW"]');
        if (!dateEl) return;
        const dateText = dateEl.innerText.trim();
        
        // Gmail today's emails show time (e.g. "4:30 PM"), not date
        const isToday = /\b\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?\b/.test(dateText) && !/[a-zA-Z]{3,}/.test(dateText);
        if (!isToday) return;

        const subjectEl = row.querySelector('.y6 span') || row.querySelector('span.bog') || row.querySelector('[class*="subject"]');
        if (!subjectEl) return;
        const subject = subjectEl.innerText.trim();

        const snippetEl = row.querySelector('.y2') || row.querySelector('.yi') || row.querySelector('[class*="snippet"]');
        const snippet = snippetEl ? snippetEl.innerText.trim() : '';

        // Skip if meeting cancelled
        if (isMeetingCancelled(subject, snippet)) return;

        const senderEl = row.querySelector('.yW span') || row.querySelector('.yW') || row.querySelector('[class*="sender"]');
        const senderText = senderEl ? senderEl.innerText.trim() : '';
        const senderEmail = senderEl ? senderEl.getAttribute('email') || senderEl.getAttribute('title') || '' : '';

        // STRICT guard: Only process actual meeting emails
        if (!checkIfMeetingEmail(`${subject} ${snippet}`, subject, senderEmail)) return;

        let platform = null;
        let meetingLink = null;

        for (const config of activeDomains) {
          const match = `${subject} ${snippet}`.match(config.regex);
          if (match) {
            platform = config.name;
            meetingLink = match[0];
            if (!meetingLink.startsWith('http')) meetingLink = `https://${meetingLink}`;
            break;
          }
        }

        if (!meetingLink) {
          const combinedLower = `${subject} ${snippet} ${senderEmail}`.toLowerCase();
          if (combinedLower.includes('zoho') || senderEmail.includes('zoho')) {
            platform = 'zoho-meeting';
            let domain = 'meeting.zoho.in';
            if (senderEmail && senderEmail.includes('@')) domain = senderEmail.split('@')[1];
            meetingLink = `https://${domain}`;
          } else if (combinedLower.includes('zoom') || senderEmail.includes('zoom')) {
            platform = 'zoom';
            meetingLink = 'https://zoom.us';
          } else if (combinedLower.includes('google') || combinedLower.includes('meet.')) {
            platform = 'google-meet';
            meetingLink = 'https://meet.google.com';
          } else {
            return;
          }
        }

        const timing = parseDateAndTime(`${subject} ${snippet}`);
        const emailId = `inbox-${subject}-${timing.startTime.getTime()}`;
        if (processedInboxIds.has(emailId)) return;
        processedInboxIds.add(emailId);

        const payload = {
          title: subject,
          description: snippet,
          startTime: timing.startTime.toISOString(),
          meetingLink: meetingLink,
          platform: platform,
          organizer: senderEmail ? `${senderText} <${senderEmail}>` : senderText || null,
          attendees: []
        };

        console.log('[FI-MOM] Scanned today\'s meeting from Gmail inbox:', subject);
        
        reportScanStatus({
          type: 'found',
          message: `Found meeting in inbox: "${subject}"`,
          subject,
          platform: platform,
          startTime: timing.startTime.toISOString(),
          attendeeCount: 0
        });

        if (window.FiMom && typeof window.FiMom.sendScheduledMeeting === 'function') {
          window.FiMom.sendScheduledMeeting(payload);
        } else {
          chrome.runtime.sendMessage({ type: 'SCHEDULED_MEETING_DETECTED', payload });
        }
      } catch (e) {
        console.error('[FI-MOM] Gmail inbox row scan error:', e);
      }
    });
  }

  function scanZohoMailInbox() {
    let rows = document.querySelectorAll('.zmListItem');
    if (rows.length === 0) rows = document.querySelectorAll('.zmlItem');
    if (rows.length === 0) rows = document.querySelectorAll('[class*="ListItem"]');
    if (rows.length === 0) return;

    rows.forEach(row => {
      try {
        const dateEl = row.querySelector('.zmListDate') || 
                       row.querySelector('.zmlDate') || 
                       row.querySelector('.zmReadListDate') ||
                       row.querySelector('.listDate') ||
                       row.querySelector('[class*="Date"]');
        if (!dateEl) return;
        const dateText = dateEl.innerText.trim();
        
        // Zoho today's emails show time, e.g. "4:30 PM", not date
        const isToday = /\b\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?\b/.test(dateText) && !/[a-zA-Z]{3,}/.test(dateText);
        if (!isToday) return;

        const subjectEl = row.querySelector('.zmListSubject') || 
                          row.querySelector('.zmlSubject') ||
                          row.querySelector('[class*="subject"]');
        if (!subjectEl) return;
        const subject = subjectEl.innerText.trim();

        const snippetEl = row.querySelector('.zmListExcerpt') || 
                          row.querySelector('.zmlExcerpt') ||
                          row.querySelector('[class*="excerpt"]') ||
                          row.querySelector('[class*="Snippet"]');
        const snippet = snippetEl ? snippetEl.innerText.trim() : '';

        // Skip if meeting cancelled
        if (isMeetingCancelled(subject, snippet)) return;

        const senderEl = row.querySelector('.zmListFrom') || 
                         row.querySelector('.zmlSender') ||
                         row.querySelector('[class*="sender"]');
        const senderText = senderEl ? senderEl.innerText.trim() : '';
        const senderEmail = senderEl ? senderEl.getAttribute('title') || senderEl.getAttribute('email') || '' : '';

        // STRICT guard: Only process actual meeting emails
        if (!checkIfMeetingEmail(`${subject} ${snippet}`, subject, senderEmail)) return;

        let platform = null;
        let meetingLink = null;

        for (const config of activeDomains) {
          const match = `${subject} ${snippet}`.match(config.regex);
          if (match) {
            platform = config.name;
            meetingLink = match[0];
            if (!meetingLink.startsWith('http')) meetingLink = `https://${meetingLink}`;
            break;
          }
        }

        if (!meetingLink) {
          const combinedLower = `${subject} ${snippet} ${senderEmail}`.toLowerCase();
          if (combinedLower.includes('zoho') || senderEmail.includes('zoho')) {
            platform = 'zoho-meeting';
            let domain = 'meeting.zoho.in';
            if (senderEmail && senderEmail.includes('@')) domain = senderEmail.split('@')[1];
            meetingLink = `https://${domain}`;
          } else if (combinedLower.includes('zoom') || senderEmail.includes('zoom')) {
            platform = 'zoom';
            meetingLink = 'https://zoom.us';
          } else if (combinedLower.includes('google') || combinedLower.includes('meet.')) {
            platform = 'google-meet';
            meetingLink = 'https://meet.google.com';
          } else {
            return;
          }
        }

        const timing = parseDateAndTime(`${subject} ${snippet}`);
        const emailId = `inbox-${subject}-${timing.startTime.getTime()}`;
        if (processedInboxIds.has(emailId)) return;
        processedInboxIds.add(emailId);

        const payload = {
          title: subject,
          description: snippet,
          startTime: timing.startTime.toISOString(),
          meetingLink: meetingLink,
          platform: platform,
          organizer: senderEmail ? `${senderText} <${senderEmail}>` : senderText || null,
          attendees: []
        };

        console.log('[FI-MOM] Scanned today\'s meeting from Zoho inbox:', subject);
        
        reportScanStatus({
          type: 'found',
          message: `Found meeting in inbox: "${subject}"`,
          subject,
          platform: platform,
          startTime: timing.startTime.toISOString(),
          attendeeCount: 0
        });

        if (window.FiMom && typeof window.FiMom.sendScheduledMeeting === 'function') {
          window.FiMom.sendScheduledMeeting(payload);
        } else {
          chrome.runtime.sendMessage({ type: 'SCHEDULED_MEETING_DETECTED', payload });
        }
      } catch (e) {
        console.error('[FI-MOM] Zoho inbox row scan error:', e);
      }
    });
  }

  function isMeetingCancelled(subject, text) {
    const combined = `${subject} ${text}`.toLowerCase();
    return combined.includes('cancelled:') || 
           combined.includes('canceled:') || 
           combined.includes('cancellation') || 
           combined.includes('meeting cancelled') || 
           combined.includes('meeting canceled') ||
           combined.includes('event cancelled') ||
           combined.includes('event canceled') ||
           combined.includes('cancelled meeting') ||
           combined.includes('canceled meeting');
  }

  // Expose a manual re-scan function that the popup can trigger
  window.__fiMomRescanEmail = function () {
    lastProcessedEmailId = null; // Reset dedup so it scans again
    processedInboxIds.clear();
    runScrapers();
  };
})();
