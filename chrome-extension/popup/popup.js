// FI MOM — Action popup (tabbed UI)

const PLATFORM_LABELS = {
  'google-meet':  'Google Meet',
  'zoom':         'Zoom',
  'zoho-meeting': 'Zoho Meeting',
  'teams':        'Microsoft Teams',
  'webex':        'Webex',
};

const PLATFORM_ICONS = {
  'google-meet':  '🎥',
  'zoom':         '📹',
  'zoho-meeting': '🟠',
  'teams':        '💼',
  'webex':        '🔷',
};

const DEFAULT_DOMAINS = [
  { name: 'google-meet', regex: 'meet\\.google\\.com\\/[a-z0-9-]+', enabled: true, builtin: true },
  { name: 'zoom', regex: '(?:[a-z0-9-]+\\.)?zoom\\.us\\/(?:j|wc|s)\\/\\d+', enabled: true, builtin: true },
  { name: 'zoho-meeting', regex: '(?:[a-z0-9-]+\\.)?(?:meeting\\.zoho|zohomeetings?)\\.(?:com|in)\\/meeting\\/(?:register|join|status)\\?key=[a-zA-Z0-9%_-]+', enabled: true, builtin: true },
  { name: 'teams', regex: '(?:teams\\.microsoft\\.com\\/l\\/meetup-join\\/[a-zA-Z0-9%_\\-\\.\\/]+|teams\\.live\\.com\\/meet\\/\\d+)', enabled: true, builtin: true },
  { name: 'webex', regex: '[^/]+\\.webex\\.com\\/meet\\/[a-zA-Z0-9%__-]+', enabled: true, builtin: true },
];

// ─── Tab system ─────────────────────────────────────────────────────────────

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// ─── Avatar color ─────────────────────────────────────────────────────────────
function nameToColor(name) {
  let hash = 5381;
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) + hash) + name.charCodeAt(i) | 0;
  }
  const hue = ((hash >>> 0) % 360);
  return {
    bg:   `hsl(${hue}, 45%, 18%)`,
    text: `hsl(${hue}, 75%, 72%)`,
  };
}

// ─── DOM refs — Meeting tab ──────────────────────────────────────────────────
const $statusPill    = document.getElementById('statusPill');
const $statusLabel   = document.getElementById('statusLabel');
const $emptyState    = document.getElementById('emptyState');
const $meetingCard   = document.getElementById('meetingCard');
const $platformIcon  = document.getElementById('platformIcon');
const $platformName  = document.getElementById('platformName');
const $meetingId     = document.getElementById('meetingId');
const $copyIdBtn     = document.getElementById('copyIdBtn');
const $hostRow       = document.getElementById('hostRow');
const $hostName      = document.getElementById('hostName');
const $membersCount  = document.getElementById('membersCount');
const $membersHeader = document.getElementById('membersHeader');
const $membersArrow  = document.getElementById('membersArrow');
const $membersList   = document.getElementById('membersList');
const $btnLaunch     = document.getElementById('btnLaunch');
const $btnRefresh    = document.getElementById('btnRefresh');
const $detectedTime  = document.getElementById('detectedTime');

// ─── DOM refs — Scanner tab ──────────────────────────────────────────────────
const $scanIndicator = document.getElementById('scanIndicator');
const $scanTitle     = document.getElementById('scanTitle');
const $scanMessage   = document.getElementById('scanMessage');
const $statScans     = document.getElementById('statScans');
const $statChecked   = document.getElementById('statChecked');
const $statFound     = document.getElementById('statFound');
const $btnRescan     = document.getElementById('btnRescan');
const $scanHostname  = document.getElementById('scanHostname');

// ─── DOM refs — Domains tab ──────────────────────────────────────────────────
const $domainList     = document.getElementById('domainList');
const $newDomainName  = document.getElementById('newDomainName');
const $newDomainRegex = document.getElementById('newDomainRegex');
const $btnAddDomain   = document.getElementById('btnAddDomain');

// ═══════════════════════════════════════════════════════════════════════════════
//  TAB 1: MEETING
// ═══════════════════════════════════════════════════════════════════════════════

function renderMeeting(meeting) {
  if (!meeting) {
    $emptyState.style.display = '';
    $meetingCard.style.display = 'none';
    $btnLaunch.disabled = true;
    $detectedTime.textContent = '';
    return;
  }

  $emptyState.style.display = 'none';
  $meetingCard.style.display = '';
  $btnLaunch.disabled = false;

  $platformIcon.textContent = PLATFORM_ICONS[meeting.platform] || '📡';
  $platformName.textContent = PLATFORM_LABELS[meeting.platform] || meeting.platform;

  const idText = meeting.meetingId || '—';
  $meetingId.textContent = idText;
  $copyIdBtn.style.display = meeting.meetingId ? '' : 'none';

  if (meeting.host) {
    $hostRow.style.display = '';
    $hostName.textContent = meeting.host;
  } else {
    $hostRow.style.display = 'none';
  }

  const members = meeting.members || [];
  $membersCount.textContent = members.length;

  $membersList.innerHTML = '';
  members.forEach(m => {
    const isHost = meeting.host && m.name === meeting.host;
    const colors = nameToColor(m.name || '?');
    const initial = (m.name || '?')[0].toUpperCase();

    const row = document.createElement('div');
    row.className = 'member-row';
    row.innerHTML = `
      <div class="avatar" style="background:${colors.bg};color:${colors.text}">${initial}</div>
      <div class="member-info">
        <div class="member-name">${escapeHtml(m.name || 'Unknown')}</div>
        ${m.email ? `<div class="member-email">${escapeHtml(m.email)}</div>` : ''}
      </div>
      ${isHost ? '<span class="host-tag">host</span>' : ''}
    `;
    $membersList.appendChild(row);
  });

  if (meeting.detectedAt) {
    $detectedTime.textContent = timeAgo(new Date(meeting.detectedAt));
  }
}

function renderAppStatus(status) {
  $statusPill.className = 'status-pill';
  if (status === 'connected') {
    $statusPill.classList.add('connected');
    $statusLabel.textContent = 'Connected';
  } else if (status === 'offline') {
    $statusPill.classList.add('offline');
    $statusLabel.textContent = 'App offline';
  } else {
    $statusLabel.textContent = '—';
  }
}

// ─── State loading ────────────────────────────────────────────────────────────

async function loadState() {
  const [{ currentMeeting }, { appStatus }, { fiMomScanStatus }] = await Promise.all([
    chrome.storage.session.get('currentMeeting'),
    chrome.storage.session.get('appStatus'),
    chrome.storage.session.get('fiMomScanStatus'),
  ]);
  renderMeeting(currentMeeting || null);
  renderAppStatus(appStatus || null);
  renderScanStatus(fiMomScanStatus || null);
}

chrome.storage.session.onChanged.addListener(changes => {
  if (changes.currentMeeting) renderMeeting(changes.currentMeeting.newValue || null);
  if (changes.appStatus)      renderAppStatus(changes.appStatus.newValue || null);
  if (changes.fiMomScanStatus) renderScanStatus(changes.fiMomScanStatus.newValue || null);
});

// ─── Copy button ──────────────────────────────────────────────────────────────

$copyIdBtn.addEventListener('click', async () => {
  const text = $meetingId.textContent;
  if (!text || text === '—') return;
  try {
    await navigator.clipboard.writeText(text);
    $copyIdBtn.textContent = '✓';
    $copyIdBtn.classList.add('copied');
    setTimeout(() => {
      $copyIdBtn.textContent = '⎘';
      $copyIdBtn.classList.remove('copied');
    }, 1500);
  } catch (_) {}
});

// ─── Members toggle ───────────────────────────────────────────────────────────

$membersHeader.addEventListener('click', () => {
  const open = $membersList.classList.toggle('visible');
  $membersArrow.classList.toggle('open', open);
  $membersArrow.textContent = open ? '▼' : '▶';
});

// ─── Launch button ────────────────────────────────────────────────────────────

$btnLaunch.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'LAUNCH_APP' });
  $btnLaunch.textContent = 'Launching…';
  $btnLaunch.disabled = true;
  setTimeout(() => {
    $btnLaunch.textContent = 'Launch FI MOM';
    $btnLaunch.disabled = false;
  }, 2500);
});

// ─── Refresh Participants button ──────────────────────────────────────────────

$btnRefresh?.addEventListener('click', async () => {
  $btnRefresh.classList.add('spinning');
  $btnRefresh.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: 'REFRESH_PARTICIPANTS' });
    if (res?.ok) {
      setTimeout(loadState, 1200);
    }
  } catch (_) {}
  setTimeout(() => {
    $btnRefresh.classList.remove('spinning');
    $btnRefresh.disabled = false;
  }, 2000);
});


// ═══════════════════════════════════════════════════════════════════════════════
//  TAB 2: MAIL SCANNER
// ═══════════════════════════════════════════════════════════════════════════════

function renderScanStatus(status) {
  if (!status) {
    $scanIndicator.className = 'scan-indicator idle';
    $scanTitle.textContent = 'Waiting for scan…';
    $scanMessage.className = 'scan-message idle';
    $scanMessage.textContent = 'Open Gmail or Zoho Mail to start scanning emails for meeting invites.';
    $statScans.textContent = '0';
    $statChecked.textContent = '0';
    $statFound.textContent = '0';
    $scanHostname.textContent = '—';
    return;
  }

  const result = status.lastResult || {};
  const type = result.type || 'idle';

  // Indicator
  $scanIndicator.className = `scan-indicator ${type}`;

  // Title
  const titles = {
    'found': '✅ Meeting Detected!',
    'checked': '📧 Email Scanned',
    'idle': '⏳ Waiting…',
    'error': '❌ Scan Error',
  };
  $scanTitle.textContent = titles[type] || 'Scanning…';

  // Message
  $scanMessage.className = `scan-message ${type}`;
  $scanMessage.textContent = result.message || 'No status available.';

  // Stats
  $statScans.textContent = status.totalScans || 0;
  $statChecked.textContent = status.emailsChecked || 0;
  $statFound.textContent = status.meetingsFound || 0;

  // Hostname
  $scanHostname.textContent = status.hostname || '—';
}

// Retry / re-scan button
$btnRescan.addEventListener('click', async () => {
  $btnRescan.disabled = true;
  $btnRescan.innerHTML = '<span style="display:inline-block;animation:spin 0.7s linear infinite">↻</span> Scanning…';

  try {
    // Get the active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      // Try to trigger the rescan function via scripting
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          if (typeof window.__fiMomRescanEmail === 'function') {
            window.__fiMomRescanEmail();
            return true;
          }
          return false;
        },
      });
    }
  } catch (err) {
    console.warn('[FI-MOM] Rescan failed:', err);
  }

  // Wait for status update
  setTimeout(async () => {
    const { fiMomScanStatus } = await chrome.storage.session.get('fiMomScanStatus');
    renderScanStatus(fiMomScanStatus || null);
    $btnRescan.disabled = false;
    $btnRescan.innerHTML = '<span>↻</span> Re-scan Current Email';
  }, 2000);
});


// ═══════════════════════════════════════════════════════════════════════════════
//  TAB 3: DOMAINS
// ═══════════════════════════════════════════════════════════════════════════════

let currentDomains = [];

async function loadDomains() {
  const stored = await chrome.storage.local.get(['fiMomMeetingDomains']);
  const custom = stored?.fiMomMeetingDomains || [];

  // Merge defaults with custom
  const byName = new Map();
  for (const d of DEFAULT_DOMAINS) {
    byName.set(d.name, { ...d });
  }
  for (const d of custom) {
    if (byName.has(d.name)) {
      const existing = byName.get(d.name);
      existing.enabled = d.enabled !== false;
      if (d.regex && !existing.builtin) existing.regex = d.regex;
    } else {
      byName.set(d.name, { ...d, builtin: false });
    }
  }

  currentDomains = Array.from(byName.values());
  renderDomains();
}

function renderDomains() {
  $domainList.innerHTML = '';

  currentDomains.forEach(domain => {
    const card = document.createElement('div');
    card.className = 'domain-card';

    const icon = PLATFORM_ICONS[domain.name] || '🔗';
    const label = PLATFORM_LABELS[domain.name] || domain.name;
    const tagText = domain.builtin ? 'built-in' : 'custom';
    const tagClass = domain.builtin ? 'domain-tag' : 'domain-tag custom';
    const nameClass = domain.enabled ? 'domain-name' : 'domain-name disabled';
    const toggleClass = domain.enabled ? 'domain-toggle on' : 'domain-toggle';

    card.innerHTML = `
      <div class="domain-row">
        <span class="domain-icon">${icon}</span>
        <span class="${nameClass}">${escapeHtml(label)}</span>
        <span class="${tagClass}">${tagText}</span>
        <button class="domain-toggle-btn ${toggleClass}" data-name="${escapeHtml(domain.name)}" title="${domain.enabled ? 'Disable' : 'Enable'}"></button>
        ${!domain.builtin ? `<button class="domain-delete" data-name="${escapeHtml(domain.name)}" title="Delete">✕</button>` : ''}
      </div>
    `;
    $domainList.appendChild(card);
  });

  // Bind toggle events
  $domainList.querySelectorAll('.domain-toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => toggleDomain(btn.dataset.name));
  });

  // Bind delete events
  $domainList.querySelectorAll('.domain-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteDomain(btn.dataset.name));
  });
}

async function saveDomains() {
  // Only save the overrides (enabled state changes + custom domains)
  const overrides = currentDomains.map(d => ({
    name: d.name,
    regex: d.regex,
    enabled: d.enabled,
  }));
  await chrome.storage.local.set({ fiMomMeetingDomains: overrides });
}

async function toggleDomain(name) {
  const domain = currentDomains.find(d => d.name === name);
  if (!domain) return;
  domain.enabled = !domain.enabled;
  renderDomains();
  await saveDomains();
}

async function deleteDomain(name) {
  currentDomains = currentDomains.filter(d => d.name !== name);
  renderDomains();
  await saveDomains();
}

// Add domain form validation
function validateAddForm() {
  const name = $newDomainName.value.trim();
  const regex = $newDomainRegex.value.trim();
  $btnAddDomain.disabled = !name || !regex;
}

$newDomainName.addEventListener('input', validateAddForm);
$newDomainRegex.addEventListener('input', validateAddForm);

$btnAddDomain.addEventListener('click', async () => {
  const name = $newDomainName.value.trim().toLowerCase().replace(/\s+/g, '-');
  const rawInput = $newDomainRegex.value.trim();
  if (!name || !rawInput) return;

  // Extract clean domain (strip protocols, paths, query keys)
  let domain = rawInput.replace(/^(?:https?:\/\/)?(?:www\.)?/, '').split('/')[0].split('?')[0].trim();
  if (!domain) {
    alert('Invalid domain or URL entered.');
    return;
  }

  // Escape domain characters for regex safety
  const escapedDomain = domain.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
  // Auto-compile a robust platform regex (matches protocol, any subdomains, domain, and optional path/query)
  const regex = `(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)*${escapedDomain}(?:\\/[a-zA-Z0-9%_\\-\\.\\/\\?\\=&]*)?`;

  // Validate compiled regex
  try {
    new RegExp(regex, 'i');
  } catch (e) {
    alert('Invalid pattern generated: ' + e.message);
    return;
  }

  // Check for duplicate
  if (currentDomains.some(d => d.name === name)) {
    alert(`Platform "${name}" already exists.`);
    return;
  }

  currentDomains.push({ name, regex, enabled: true, builtin: false });
  renderDomains();
  await saveDomains();

  // Clear form
  $newDomainName.value = '';
  $newDomainRegex.value = '';
  $btnAddDomain.disabled = true;
});


// ═══════════════════════════════════════════════════════════════════════════════
//  HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function timeAgo(date) {
  const s = Math.floor((Date.now() - date.getTime()) / 1000);
  if (s < 60)  return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60)  return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

// ─── Init ─────────────────────────────────────────────────────────────────────

loadState();
loadDomains();

setInterval(() => {
  chrome.storage.session.get('currentMeeting').then(({ currentMeeting }) => {
    if (currentMeeting?.detectedAt) {
      $detectedTime.textContent = timeAgo(new Date(currentMeeting.detectedAt));
    }
  });
}, 30000);
