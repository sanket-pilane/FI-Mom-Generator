// Google Sheets push adapter.
// Sends a multi-tab payload to a user-deployed Apps Script Web App URL.
// Payload: { meetingId, sheets: [{ tab, rows: [...] }, ...] }
// No OAuth — user creates their own Web App, pastes URL into Settings.

import { fetch } from '@tauri-apps/plugin-http'

export interface SheetsConfig {
  webAppUrl: string
  hmacSecret?: string
}

export interface SheetTab {
  tab: string
  rows: Array<Record<string, unknown>>
}

export interface SheetsPushPayload {
  meetingId: string
  sheets: SheetTab[]
  signature?: string
}

export interface PushResult {
  ok: boolean
  error?: string
  details?: string
  responseText?: string
  rowsWritten?: number
}

const REQUEST_TIMEOUT_MS = 25_000
const LOG = (...args: unknown[]) => console.log('[FI-MOM Sheets]', ...args)
const ERR = (...args: unknown[]) => console.error('[FI-MOM Sheets]', ...args)

export async function pushToSheet(
  payload: { sheets: SheetTab[]; meetingId: string },
  config: SheetsConfig,
): Promise<PushResult> {
  const urlCheck = validateUrl(config.webAppUrl)
  if (!urlCheck.ok) {
    ERR('URL validation failed:', urlCheck.error)
    return { ok: false, error: urlCheck.error!, details: urlCheck.details }
  }

  // Drop empty sheets so we never write a tab with zero rows
  const sheets = payload.sheets.filter(s => Array.isArray(s.rows) && s.rows.length > 0 && s.tab.trim())
  if (sheets.length === 0) {
    return { ok: false, error: 'No data to push', details: 'All sheets are empty.' }
  }

  const body: SheetsPushPayload = { meetingId: payload.meetingId, sheets }

  if (config.hmacSecret?.trim()) {
    body.signature = await computeHmac(JSON.stringify(sheets) + payload.meetingId, config.hmacSecret.trim())
  }

  const serialized = JSON.stringify(body)
  const totalRows = sheets.reduce((sum, s) => sum + s.rows.length, 0)
  LOG('→ POST', redactUrl(config.webAppUrl), `bytes=${serialized.length}`, `tabs=${sheets.length}`, `rows=${totalRows}`)
  sheets.forEach(s => LOG('  tab:', s.tab, `rows=${s.rows.length}`, 'sample:', s.rows[0]))

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(config.webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: serialized,
      signal: controller.signal,
      redirect: 'follow',
    })

    const text = await response.text().catch(() => '')
    LOG('← status', response.status, response.statusText, `bytes=${text.length}`)
    LOG('← body:', text.slice(0, 500))

    if (!response.ok) {
      return {
        ok: false,
        error: `HTTP ${response.status} ${response.statusText}`,
        details: text.slice(0, 300) || 'Empty body',
        responseText: text,
      }
    }

    if (/accounts\.google\.com|<title>.*Sign[ -]?in/i.test(text)) {
      return {
        ok: false,
        error: 'Script requires Google sign-in',
        details: 'Re-deploy with Execute as "Me" + Access "Anyone with the link". The /exec URL must be public.',
        responseText: text,
      }
    }

    if (!text.trim()) {
      return {
        ok: false,
        error: 'Empty response from Apps Script',
        details: 'Script ran but returned nothing. Re-paste the latest template from Settings and re-deploy.',
        responseText: text,
      }
    }

    if (text.trim().startsWith('<')) {
      return {
        ok: false,
        error: 'Apps Script returned HTML (not JSON)',
        details: 'Likely an old deployment URL or wrong access permission. Re-deploy as Web app with "Anyone with the link" access and use the new /exec URL.',
        responseText: text,
      }
    }

    let parsed: { ok?: unknown; error?: unknown; count?: unknown; details?: unknown } | null = null
    try {
      parsed = JSON.parse(text)
    } catch (err) {
      return {
        ok: false,
        error: 'Response is not valid JSON',
        details: `Parse error: ${err instanceof Error ? err.message : String(err)}. First 300 chars: ${text.slice(0, 300)}`,
        responseText: text,
      }
    }

    if (parsed?.ok !== true) {
      return {
        ok: false,
        error: typeof parsed?.error === 'string' ? parsed.error : 'Script returned ok:false',
        details: typeof parsed?.details === 'string' ? parsed.details : text.slice(0, 300),
        responseText: text,
      }
    }

    const count = typeof parsed.count === 'number' ? parsed.count : totalRows
    LOG('✓ Push successful — rows written:', count)
    return { ok: true, responseText: text, rowsWritten: count }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      ERR('Request timed out')
      return { ok: false, error: `Request timed out (${REQUEST_TIMEOUT_MS / 1000}s)` }
    }
    ERR('Network error:', err)
    return { ok: false, error: 'Network error', details: err instanceof Error ? err.message : String(err) }
  } finally {
    clearTimeout(timer)
  }
}

export async function testConnection(config: SheetsConfig): Promise<PushResult> {
  const date = new Date().toISOString().split('T')[0]
  return pushToSheet(
    {
      meetingId: 'fi-mom-test',
      sheets: [{
        tab: 'Standups',
        rows: [{
          date,
          meeting_title: 'FI MOM Connection Test',
          attendee: 'Test User',
          yesterday: 'Connection test from FI MOM',
          today: '—',
          blockers: 'None',
          notes: 'Sample row — safe to delete.',
          tasks_count: 0,
          meeting_id: 'fi-mom-test',
        }],
      }],
    },
    config,
  )
}

function validateUrl(url: string): { ok: boolean; error?: string; details?: string } {
  if (!url || typeof url !== 'string') return { ok: false, error: 'URL is empty' }
  const trimmed = url.trim()
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: 'URL is malformed' }
  }
  if (parsed.protocol !== 'https:') return { ok: false, error: 'URL must use https://' }
  if (parsed.hostname !== 'script.google.com') {
    return { ok: false, error: 'Host must be script.google.com', details: `Got: ${parsed.hostname}` }
  }
  if (!parsed.pathname.startsWith('/macros/s/')) {
    return { ok: false, error: 'URL must start with /macros/s/', details: 'Use the Web app /exec URL, not the script editor URL.' }
  }
  if (!parsed.pathname.endsWith('/exec')) {
    return {
      ok: false,
      error: 'URL must end with /exec',
      details: parsed.pathname.endsWith('/dev')
        ? 'You pasted the /dev (test) URL. Use the /exec (deployed) URL — Deploy → Manage deployments → copy Web app URL.'
        : 'Get the URL from Deploy → New deployment → Web app.',
    }
  }
  return { ok: true }
}

function redactUrl(url: string): string {
  return url.replace(/\/s\/[^/]+\//, '/s/<id>/')
}

async function computeHmac(message: string, secret: string): Promise<string> {
  try {
    const encoder = new TextEncoder()
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    )
    const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
    return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return ''
  }
}
