// FI MOM — Bot chat popup (bottom-right, Shadow DOM isolated)
window.FiMom = window.FiMom || {};

const BANNER_HOST_ID = '__fi-mom-bot-root';
const AUTO_DISMISS_SECS = 25;

const PLATFORM_LABELS = {
  'google-meet':  'Google Meet',
  'zoom':         'Zoom',
  'zoho-meeting': 'Zoho Meeting',
  'teams':        'Microsoft Teams',
  'webex':        'Webex',
};

const PLATFORM_COLORS = {
  'google-meet':  '#6ee7b7',
  'zoom':         '#93c5fd',
  'zoho-meeting': '#fca5a5',
  'teams':        '#c4b5fd',
  'webex':        '#67e8f9',
};

const PLATFORM_GREET = {
  'google-meet':  'spotted a Google Meet call',
  'zoom':         'spotted a Zoom meeting',
  'zoho-meeting': 'found a Zoho Meeting',
  'teams':        'spotted a Teams meeting',
  'webex':        'found a Webex meeting',
};

window.FiMom._banner = null; // { host, shadow, timer, msgEl, progressEl }

window.FiMom.showBanner = function showBanner(payload) {
  window.FiMom.dismissBanner();

  const accent = PLATFORM_COLORS[payload.platform] || '#818cf8';
  const label  = PLATFORM_LABELS[payload.platform] || payload.platform;
  const greet  = PLATFORM_GREET[payload.platform]  || 'detected a meeting';
  const hostLine = payload.host ? ` with <strong style="color:#f1f5f9">${payload.host}</strong>` : '';
  const memberLine = payload.members?.length
    ? `<br><span style="color:#64748b;font-size:11px">${payload.members.length} participant${payload.members.length !== 1 ? 's' : ''} found</span>`
    : '';

  const host = document.createElement('div');
  host.id = BANNER_HOST_ID;
  host.style.cssText = 'position:fixed;bottom:0;right:0;z-index:2147483647;pointer-events:none';

  const shadow = host.attachShadow({ mode: 'closed' });

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }

      .container {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 10px;
        padding: 0 20px 20px 0;
        pointer-events: none;
      }

      /* ── Card ─────────────────────────── */
      .card {
        pointer-events: all;
        width: 288px;
        background: #0d1525;
        border: 1px solid ${accent}33;
        border-radius: 18px;
        box-shadow:
          0 24px 64px rgba(0,0,0,0.6),
          0 0 0 1px ${accent}1a,
          inset 0 1px 0 rgba(255,255,255,0.04);
        overflow: hidden;
        font-family: system-ui,-apple-system,sans-serif;
        transform: translateY(24px) scale(0.94);
        opacity: 0;
        transition:
          transform 0.45s cubic-bezier(0.16,1,0.3,1),
          opacity   0.3s  ease;
      }
      .card.show {
        transform: translateY(0) scale(1);
        opacity: 1;
      }
      .card.hiding {
        transform: translateY(20px) scale(0.92);
        opacity: 0;
        transition:
          transform 0.25s ease,
          opacity   0.2s  ease;
      }

      /* ── Header ───────────────────────── */
      .card-head {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 12px 14px 0;
      }
      .brand-dot {
        width: 7px; height: 7px; border-radius: 50%;
        background: ${accent};
        animation: breathe 2s infinite;
      }
      @keyframes breathe {
        0%,100% { opacity:1; transform:scale(1);    }
        50%      { opacity:.4; transform:scale(.8); }
      }
      .brand {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.8px;
        color: ${accent};
        text-transform: uppercase;
      }
      .spacer { flex: 1; }
      .btn-x {
        width: 20px; height: 20px;
        background: transparent;
        border: 1px solid #1e293b;
        border-radius: 50%;
        color: #475569;
        font-size: 14px;
        cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        line-height: 1;
        transition: background .12s, color .12s;
        flex-shrink: 0;
      }
      .btn-x:hover { background: #1e293b; color: #e2e8f0; }

      /* ── Body ─────────────────────────── */
      .card-body {
        padding: 10px 14px 12px;
      }
      .msg {
        font-size: 13.5px;
        line-height: 1.55;
        color: #cbd5e1;
      }
      .msg strong { color: #f1f5f9; }

      .meeting-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        margin-top: 8px;
        padding: 3px 9px;
        background: #1a2235;
        border: 1px solid #1e2d3d;
        border-radius: 99px;
        font-size: 11px;
        font-family: ui-monospace, monospace;
        color: #64748b;
        letter-spacing: 0.4px;
      }

      /* ── Footer buttons ───────────────── */
      .card-footer {
        display: flex;
        gap: 7px;
        padding: 0 14px 14px;
      }
      .btn-yes {
        flex: 1;
        padding: 8px 10px;
        background: ${accent};
        color: #0a0e19;
        border: none;
        border-radius: 10px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        transition: filter .15s, transform .1s;
        letter-spacing: 0.1px;
      }
      .btn-yes:hover  { filter: brightness(1.12); }
      .btn-yes:active { transform: scale(0.97); }

      .btn-no {
        padding: 8px 12px;
        background: transparent;
        border: 1px solid #1e293b;
        border-radius: 10px;
        font-size: 12px;
        color: #475569;
        cursor: pointer;
        transition: background .12s, color .12s, border-color .12s;
        white-space: nowrap;
      }
      .btn-no:hover { background: #1e293b; color: #94a3b8; border-color: #334155; }

      /* ── Progress bar (countdown) ─────── */
      .progress {
        height: 2px;
        background: ${accent}33;
        position: relative;
        overflow: hidden;
      }
      .progress-fill {
        position: absolute;
        inset: 0;
        background: linear-gradient(90deg, ${accent}99, ${accent});
        transform-origin: left;
        animation: shrink linear forwards;
      }
      @keyframes shrink {
        from { transform: scaleX(1); }
        to   { transform: scaleX(0); }
      }

      /* ── Bot avatar ───────────────────── */
      .avatar-wrap {
        pointer-events: all;
        position: relative;
        width: 52px; height: 52px;
        transform: scale(0) rotate(-15deg);
        transition: transform 0.5s cubic-bezier(0.16,1,0.3,1);
        transition-delay: 0.15s;
      }
      .avatar-wrap.show {
        transform: scale(1) rotate(0deg);
      }
      .avatar-wrap.hiding {
        transform: scale(0) rotate(10deg);
        transition-delay: 0s;
        transition-duration: 0.2s;
      }
      .avatar {
        width: 52px; height: 52px;
        border-radius: 50%;
        background: linear-gradient(135deg, #6366f1 0%, #818cf8 60%, #a5b4fc 100%);
        display: flex; align-items: center; justify-content: center;
        font-size: 22px;
        font-weight: 900;
        color: #fff;
        box-shadow: 0 6px 24px rgba(99,102,241,.5);
        user-select: none;
        letter-spacing: -1px;
      }
      .avatar-ring {
        position: absolute;
        inset: -5px;
        border-radius: 50%;
        border: 2px solid rgba(99,102,241,.35);
        animation: ring-pulse 2.2s infinite ease-out;
      }
      .avatar-ring:nth-child(2) {
        inset: -10px;
        border-color: rgba(99,102,241,.18);
        animation-delay: 0.4s;
      }
      @keyframes ring-pulse {
        0%   { transform: scale(1);   opacity: 1;  }
        100% { transform: scale(1.3); opacity: 0;  }
      }
    </style>

    <div class="container">
      <div class="card" id="card">
        <div class="card-head">
          <div class="brand-dot"></div>
          <span class="brand">FI MOM</span>
          <span class="spacer"></span>
          <button class="btn-x" id="btnX">×</button>
        </div>

        <div class="card-body">
          <div class="msg" id="msg">
            Hey! I've ${greet}${hostLine}. Should I keep a record of this for you? 📝${memberLine}
          </div>
          ${payload.meetingId
            ? `<div class="meeting-chip">🔗 ${payload.meetingId}</div>`
            : ''}
        </div>

        <div class="card-footer">
          <button class="btn-yes" id="btnYes">🎙 Yes, let's record!</button>
          <button class="btn-no"  id="btnNo">Not now</button>
        </div>

        <div class="progress">
          <div class="progress-fill" id="progressFill" style="animation-duration:${AUTO_DISMISS_SECS}s"></div>
        </div>
      </div>

      <div class="avatar-wrap" id="avatarWrap">
        <div class="avatar-ring"></div>
        <div class="avatar-ring"></div>
        <div class="avatar">M</div>
      </div>
    </div>
  `;

  document.documentElement.appendChild(host);

  // Staggered entrance: card first, avatar after
  const card       = shadow.querySelector('#card');
  const avatarWrap = shadow.querySelector('#avatarWrap');

  requestAnimationFrame(() => requestAnimationFrame(() => {
    card.classList.add('show');
    setTimeout(() => avatarWrap.classList.add('show'), 80);
  }));

  // Countdown — auto dismiss
  let remaining = AUTO_DISMISS_SECS;
  const tick = setInterval(() => {
    remaining--;
    if (remaining <= 0) { clearInterval(tick); window.FiMom.dismissBanner(); }
  }, 1000);

  // Pause countdown when user hovers the card
  card.addEventListener('mouseenter', () => clearInterval(tick));

  shadow.querySelector('#btnYes').addEventListener('click', () => {
    try { chrome.runtime.sendMessage({ type: 'LAUNCH_APP' }); } catch (_) {}
    clearInterval(tick);
    window.FiMom.dismissBanner();
  });

  shadow.querySelector('#btnNo').addEventListener('click', () => {
    clearInterval(tick);
    window.FiMom.dismissBanner();
  });

  shadow.querySelector('#btnX').addEventListener('click', () => {
    clearInterval(tick);
    window.FiMom.dismissBanner();
  });

  const msgEl = shadow.querySelector('#msg');
  window.FiMom._banner = { host, shadow, timer: tick, msgEl, card, avatarWrap };
};

window.FiMom.dismissBanner = function dismissBanner() {
  const state = window.FiMom._banner;
  if (!state) return;
  clearInterval(state.timer);

  state.card.classList.add('hiding');
  state.avatarWrap.classList.add('hiding');

  setTimeout(() => state.host.remove(), 280);
  window.FiMom._banner = null;
};

window.FiMom.updateBanner = function updateBanner(payload) {
  const state = window.FiMom._banner;
  if (!state || !state.msgEl) return;

  const memberCount = payload.members?.length || 0;
  if (memberCount === 0) return;

  const greet = PLATFORM_GREET[payload.platform] || 'detected a meeting';
  const hostLine = payload.host
    ? ` with <strong style="color:#f1f5f9">${payload.host}</strong>`
    : '';

  // Soft update — swap message text without rebuilding the whole popup
  state.msgEl.innerHTML = `
    Hey! I've ${greet}${hostLine} —
    <strong style="color:#f1f5f9">${memberCount} participant${memberCount !== 1 ? 's' : ''}</strong> already in.
    Should I keep a record? 📝
  `;
};
