# FI MOM Meeting Detector

Chrome / Edge extension (Manifest V3) — companion to the **FI MOM** desktop app.

Detects when you join a supported meeting, scrapes participant names and emails where accessible, and notifies the FI MOM desktop app (`localhost:7734`) so it can prompt you to start recording.

---

## Supported Platforms

| Platform | Detection | Names | Emails |
|---|---|---|---|
| Google Meet | ✅ | ✅ | ⚠️ Hover-card popups only |
| Zoom Web Client | ✅ | ✅ | ❌ Not exposed in DOM |
| Zoho Meeting | ✅ | ✅ | ⚠️ `data-email` attr if present |
| Microsoft Teams Web | ✅ | ✅ | ⚠️ UPN from `data-object-id` if present |
| Webex Web | ✅ | ✅ | ⚠️ `data-email` attr if present |

---

## Load Unpacked in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `chrome-extension/` folder
5. Extension icon appears in the toolbar

## Load Unpacked in Edge

1. Open `edge://extensions`
2. Enable **Developer mode** (left sidebar toggle)
3. Click **Load unpacked**
4. Select the `chrome-extension/` folder

Both Chrome and Edge are Chromium-based — the same extension works on both.

---

## Usage

1. **Start FI MOM desktop app first** — it runs an HTTP server on `localhost:7734`
2. Join any supported meeting in your browser
3. The extension auto-detects the meeting, scrapes the participant list, and POSTs to the desktop app
4. FI MOM shows a prompt to start recording

The green badge dot (●) on the extension icon indicates an active meeting is detected.

**If the desktop app is not running:** the extension retries 3 times with exponential backoff (5s → 10s → 20s), then drops silently. No error is shown to the user.

---

## Payload Shape

```json
{
  "platform": "google-meet",
  "meetingUrl": "https://meet.google.com/abc-defg-hij",
  "meetingId": "abc-defg-hij",
  "host": "Pritam Shah",
  "members": [
    { "name": "Pritam Shah", "email": "pritam@fristinetech.com" },
    { "name": "Sanket Pilane", "email": null }
  ],
  "detectedAt": "2025-05-08T10:30:00.000Z",
  "tabId": 12345
}
```

POSTed to: `http://localhost:7734/meeting-detected`  
Content-Type: `application/json`

---

## Tauri App Requirements

The desktop app must expose:

```
POST http://localhost:7734/meeting-detected
```

Return any `2xx` status on success. The extension does not read the response body.

---

## Privacy

- **No external servers.** All data goes exclusively to `localhost:7734`.
- No analytics, no telemetry, no third-party requests.
- Participant data never leaves the local machine.

---

## File Structure

```
chrome-extension/
├── manifest.json
├── background/
│   └── service-worker.js    # Tab lifecycle, dedup, POST to app
├── content/
│   ├── index.js             # Orchestrator — detects platform, drives scrapers
│   ├── scrapers/
│   │   ├── googleMeet.js
│   │   ├── zoom.js
│   │   ├── zohoMeeting.js
│   │   ├── teams.js
│   │   └── webex.js
│   └── utils/
│       ├── waitFor.js       # DOM polling helper
│       └── sender.js        # chrome.runtime.sendMessage wrappers
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

---

## Notes for Developers

- Vanilla JS, no bundler, no npm — load unpacked directly.
- Content scripts use a shared `window.FiMom` namespace (ES module imports are not supported in manifest-injected content scripts in MV3).
- The service worker uses `chrome.storage.session` for dedup state — persists through SW restarts within a browser session, clears on browser close.
- DOM selectors for each platform are best-effort — meeting frontends change frequently. Update scrapers in `content/scrapers/` if detection breaks.
