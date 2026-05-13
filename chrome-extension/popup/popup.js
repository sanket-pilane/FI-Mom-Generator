// FI MOM — Action popup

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

// ─── Avatar color ─────────────────────────────────────────────────────────────
// Deterministic hue from name — same name always gets same color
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

// ─── DOM refs ─────────────────────────────────────────────────────────────────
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

// ─── Render ───────────────────────────────────────────────────────────────────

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
  const [{ currentMeeting }, { appStatus }] = await Promise.all([
    chrome.storage.session.get('currentMeeting'),
    chrome.storage.session.get('appStatus'),
  ]);
  renderMeeting(currentMeeting || null);
  renderAppStatus(appStatus || null);
}

chrome.storage.session.onChanged.addListener(changes => {
  if (changes.currentMeeting) renderMeeting(changes.currentMeeting.newValue || null);
  if (changes.appStatus)      renderAppStatus(changes.appStatus.newValue || null);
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
      // Wait briefly for the SCRAPE_UPDATE to come back, then reload state
      setTimeout(loadState, 1200);
    }
  } catch (_) {}
  setTimeout(() => {
    $btnRefresh.classList.remove('spinning');
    $btnRefresh.disabled = false;
  }, 2000);
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

setInterval(() => {
  chrome.storage.session.get('currentMeeting').then(({ currentMeeting }) => {
    if (currentMeeting?.detectedAt) {
      $detectedTime.textContent = timeAgo(new Date(currentMeeting.detectedAt));
    }
  });
}, 30000);
