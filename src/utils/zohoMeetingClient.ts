import { fetch } from '@tauri-apps/plugin-http'
import { useSettingsStore } from '../store/settingsStore'

// In-memory token cache (never written to localStorage)
let accessToken: string | null = null
let accessTokenExpiresAt: number | null = null // timestamp in ms

export interface ZohoUser {
  zsoid: string
  zuid: string
  displayName: string
  primaryEmail: string
}

export interface ZohoSession {
  meetingKey: string
  topic: string
  presenterEmail: string
  startTime: string
  endTime: string
  duration: number // in hours
  timezone: string
  joinLink: string
}

export interface ZohoParticipant {
  name: string
  email: string
  role: string
}

/**
 * Formats a JS Date to Zoho API format: "MMM dd, yyyy hh:mm a"
 * e.g., "Jun 19, 2026 07:00 PM"
 */
export function formatZohoDate(date: Date): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const month = months[date.getMonth()]
  const day = String(date.getDate()).padStart(2, '0')
  const year = date.getFullYear()

  let hours = date.getHours()
  const ampm = hours >= 12 ? 'PM' : 'AM'
  hours = hours % 12
  hours = hours ? hours : 12 // the hour '0' should be '12'
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${month} ${day}, ${year} ${String(hours).padStart(2, '0')}:${minutes} ${ampm}`
}

/**
 * Parses the Zoho date format e.g., "Jun 19, 2020 07:00 PM IST" to JS Date.
 * Handles Indian Standard Time (IST = UTC+5:30).
 */
export function parseZohoDate(dateStr: string): Date {
  // If it's already a numeric timestamp string
  if (/^\d+$/.test(dateStr)) {
    return new Date(Number(dateStr))
  }

  const regex = /^([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}):(\d{2})\s+(AM|PM)\s*([A-Z]{3,4})?$/
  const match = dateStr.match(regex)
  if (match) {
    const [_, mon, dayStr, yrStr, hrStr, minStr, ampm, tz] = match
    const months: Record<string, number> = {
      Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
      Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11
    }
    const year = parseInt(yrStr, 10)
    const month = months[mon] ?? 0
    const day = parseInt(dayStr, 10)
    let hour = parseInt(hrStr, 10)
    const minute = parseInt(minStr, 10)

    if (ampm === 'PM' && hour < 12) hour += 12
    if (ampm === 'AM' && hour === 12) hour = 0

    let offsetMs = 0
    if (tz === 'IST') {
      offsetMs = 5.5 * 60 * 60 * 1000
    }

    const utcMs = Date.UTC(year, month, day, hour, minute) - offsetMs
    return new Date(utcMs)
  }

  const parsed = new Date(dateStr)
  if (!isNaN(parsed.getTime())) return parsed
  throw new Error(`Invalid Zoho date format: ${dateStr}`)
}

/**
 * Maps Zoho API/HTTP error codes to user-friendly messages.
 */
function mapZohoErrorCode(code: string | number, defaultMsg: string): string {
  const codeNum = Number(code)
  if (codeNum === 401) return 'Token expired — reconnecting automatically...'
  if (codeNum === 403) return 'Permission denied — check scopes include ZohoMeeting.meeting.READ, ZohoMeeting.meeting.CREATE, ZohoMeeting.meeting.UPDATE, ZohoMeeting.meeting.DELETE'
  if (codeNum === 1025) return 'Organisation ID mismatch — reconnect in Settings'
  if (codeNum === 4000) return 'Meeting not found — it may have been deleted'
  return defaultMsg
}

/**
 * Handles Zoho OAuth token refresh.
 * Accesses credentials from Settings store.
 */
export async function refreshAccessToken(): Promise<string> {
  const { zohoClientId, zohoClientSecret, zohoRefreshToken } = useSettingsStore.getState()
  if (!zohoClientId || !zohoClientSecret || !zohoRefreshToken) {
    throw new Error('Zoho credentials missing in settings')
  }

  if (accessToken && accessTokenExpiresAt && Date.now() < accessTokenExpiresAt) {
    return accessToken
  }

  console.log('[FI-MOM Zoho] Refreshing access token...')
  const params = new URLSearchParams()
  params.append('refresh_token', zohoRefreshToken)
  params.append('client_id', zohoClientId)
  params.append('client_secret', zohoClientSecret)
  params.append('grant_type', 'refresh_token')

  const response = await fetch('https://accounts.zoho.in/oauth/v2/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  })

  if (!response.ok) {
    const text = await response.text()
    console.error('[FI-MOM Zoho] Token refresh request failed:', text)
    throw new Error(`Token refresh failed: ${response.statusText}`)
  }

  const data = (await response.json()) as { access_token: string; expires_in_sec?: number; error?: string }
  if (data.error) {
    console.error('[FI-MOM Zoho] Token refresh response error:', data.error)
    throw new Error(`Token refresh response error: ${data.error}`)
  }

  accessToken = data.access_token
  const expiresSec = data.expires_in_sec ?? 3600
  accessTokenExpiresAt = Date.now() + expiresSec * 1000 - 60000 // 60s buffer

  console.log(`[FI-MOM Zoho] Token refreshed. Active token suffix: ...${accessToken.slice(-6)}`)
  return accessToken
}

/**
 * Wraps fetches with OAuth headers and auto-retry on 401.
 */
async function makeAuthorizedCall(url: string, options: RequestInit = {}): Promise<Response> {
  let token = await refreshAccessToken()

  const headers = new Headers(options.headers || {})
  headers.set('Authorization', `Zoho-oauthtoken ${token}`)
  headers.set('Content-Type', 'application/json;charset=UTF-8')
  headers.set('X-ZSOURCE', 'FI-MOM')

  let res = await fetch(url, { ...options, headers })

  if (res.status === 401) {
    console.warn('[FI-MOM Zoho] 401 Unauthorized received. Clearing token cache and retrying...')
    accessToken = null
    accessTokenExpiresAt = null

    token = await refreshAccessToken()
    
    const retryHeaders = new Headers(options.headers || {})
    retryHeaders.set('Authorization', `Zoho-oauthtoken ${token}`)
    retryHeaders.set('Content-Type', 'application/json;charset=UTF-8')
    retryHeaders.set('X-ZSOURCE', 'FI-MOM')
    
    res = await fetch(url, { ...options, headers: retryHeaders })

    if (res.status === 401) {
      throw new Error('Zoho session expired — reconnect (Check if OAuth scopes include ZohoMeeting.meeting.CREATE / UPDATE / DELETE)')
    }
  }

  return res;
}

/**
 * Handles HTTP status/internal Zoho error mapping.
 */
async function parseResponseJson(res: Response, isSessionList = false): Promise<any> {
  const text = await res.text()
  let data: any
  try {
    data = JSON.parse(text)
  } catch (e) {
    if (res.status === 403) throw new Error(mapZohoErrorCode(403, 'Permission denied'))
    if (res.status === 404) {
      if (isSessionList) throw new Error('No upcoming meetings found in Zoho Meeting')
      throw new Error('Not found')
    }
    throw new Error(`Request failed with status ${res.status}: ${text || res.statusText}`)
  }

  const errObj = data.error || (data.code !== undefined && data.message !== undefined ? data : null)
  if (errObj && errObj.code !== undefined) {
    const msg = mapZohoErrorCode(errObj.code, errObj.message || 'API error')
    throw new Error(msg)
  }

  if (res.status === 403) {
    throw new Error(mapZohoErrorCode(403, 'Permission denied'))
  }
  if (res.status === 404) {
    if (isSessionList) throw new Error('No upcoming meetings found in Zoho Meeting')
    throw new Error('Not found')
  }

  return data
}

/**
 * Fetch current user details.
 * Caches zsoid (Organisation ID) immediately in settingsStore.
 */
export async function getUserDetails(): Promise<ZohoUser> {
  try {
    const res = await makeAuthorizedCall('https://meeting.zoho.in/api/v2/user.json')
    const data = await parseResponseJson(res)

    const userObj = data.userDetails || data
    const zsoid = String(userObj.zsoid || '')
    const zuid = String(userObj.zuid || userObj.userId || '')
    const displayName = String(userObj.displayName || userObj.name || '')
    const primaryEmail = String(userObj.primaryEmail || userObj.email || '')

    if (!zsoid) {
      throw new Error('Could not retrieve zsoid from user details')
    }

    useSettingsStore.getState().updateSettings({ zohoZsoid: zsoid, zohoZuid: zuid })
    return { zsoid, zuid, displayName, primaryEmail }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    console.error(`[FI-MOM Zoho] getUserDetails failed: ${errMsg}`)
    throw err
  }
}

/**
 * List upcoming meetings for org zsoid.
 */
export async function listUpcomingMeetings(zsoid: string): Promise<ZohoSession[]> {
  try {
    const res = await makeAuthorizedCall(
      `https://meeting.zoho.in/api/v2/${zsoid}/sessions.json?listtype=upcoming&index=1&count=25`
    )
    const data = await parseResponseJson(res, true)

    // Handles arrays, or wrapping session / sessions arrays
    const sessionsRaw = Array.isArray(data)
      ? data
      : (data.session || data.sessions || [])

    const mapped: ZohoSession[] = []

    for (const s of sessionsRaw) {
      let startTime = s.startTime || ''
      if (!startTime && s.startTimeMillis) {
        try {
          startTime = formatZohoDate(new Date(Number(s.startTimeMillis)))
        } catch {
          // ignore
        }
      }
      if (!startTime) continue

      const meetingKey = String(s.meetingKey || s.meeting_key || s.sysId || s.sys_id || '')
      if (!meetingKey) continue

      const joinLink = String(s.joinLink || s.meetingEmbedUrl || s.meeting_embedurl || '')
      const topic = String(s.topic || s.title || 'Untitled Zoho Meeting')

      let duration = Number(s.duration || s.durationInHours || 0)
      // Normalize duration: if ms, convert to hours. If minutes, convert to hours.
      if (duration > 100000) {
        duration = duration / 3600000
      } else if (duration > 12) {
        duration = duration / 60
      }

      mapped.push({
        meetingKey,
        topic,
        presenterEmail: String(s.presenterEmail || s.presenterFullName || ''),
        startTime,
        endTime: s.endTime || '',
        duration,
        timezone: String(s.timezone || 'Asia/Kolkata'),
        joinLink,
      })
    }

    mapped.sort((a, b) => {
      try {
        return parseZohoDate(a.startTime).getTime() - parseZohoDate(b.startTime).getTime()
      } catch (e) {
        return 0
      }
    })

    return mapped
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    console.error(`[FI-MOM Zoho] listUpcomingMeetings failed: ${errMsg}`)
    throw err
  }
}

/**
 * Fetch meeting participants and map to attendees formatting.
 */
export async function getMeetingParticipants(zsoid: string, meetingKey: string): Promise<ZohoParticipant[]> {
  try {
    const res = await makeAuthorizedCall(
      `https://meeting.zoho.in/api/v2/${zsoid}/participant/${meetingKey}.json`
    )
    const data = await parseResponseJson(res)

    const participantsRaw = data.participants || []
    return participantsRaw.map((p: any) => {
      const email = String(p.email || '')
      let name = String(p.name || p.displayName || '')

      if (!name && email) {
        const prefix = email.split('@')[0]
        name = prefix
          .replace(/[\._-]/g, ' ')
          .split(/\s+/)
          .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ')
      }

      if (!name) name = 'Unknown Participant'

      return {
        name,
        email,
        role: String(p.role || 'attendee'),
      }
    })
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    console.error(`[FI-MOM Zoho] getMeetingParticipants failed: ${errMsg}`)
    throw err
  }
}

/**
 * Creates a new Zoho Meeting session.
 * @param zsoid Organization ID.
 * @param meetingData Meeting details.
 */
export async function createMeeting(
  zsoid: string,
  meetingData: {
    topic: string
    startTime: Date
    duration: number // in minutes
    timezone: string
    participants?: string[] // optional emails
  }
): Promise<ZohoSession> {
  try {
    const { zohoZuid } = useSettingsStore.getState()
    if (!zohoZuid) {
      throw new Error('User ZUID is missing in settings. Please reconnect in Settings first.')
    }

    const sessionObj: any = {
      topic: meetingData.topic,
      startTime: formatZohoDate(meetingData.startTime),
      duration: meetingData.duration * 60 * 1000, // API expects ms
      timezone: meetingData.timezone,
      presenter: Number(zohoZuid), // Mandatory presenter ZUID
    }

    if (meetingData.participants?.length) {
      sessionObj.participants = meetingData.participants.map(email => ({ email }))
    }

    const payload = { session: sessionObj }

    const res = await makeAuthorizedCall(`https://meeting.zoho.in/api/v2/${zsoid}/sessions.json`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })

    const data = await parseResponseJson(res)
    const s = data.session || data

    return {
      meetingKey: String(s.meetingKey || s.meeting_key || ''),
      topic: String(s.topic || ''),
      presenterEmail: String(s.presenterEmail || ''),
      startTime: s.startTime || '',
      endTime: s.endTime || '',
      duration: meetingData.duration / 60,
      timezone: String(s.timezone || ''),
      joinLink: String(s.joinLink || s.meetingEmbedUrl || s.meeting_embedurl || ''),
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    console.error(`[FI-MOM Zoho] createMeeting failed: ${errMsg}`)
    throw err
  }
}

/**
 * Updates an existing Zoho Meeting session.
 * @param zsoid Organization ID.
 * @param meetingKey Unique meeting key.
 * @param meetingData Updated details.
 */
export async function updateMeeting(
  zsoid: string,
  meetingKey: string,
  meetingData: {
    topic?: string
    startTime?: Date
    duration?: number // in minutes
    timezone?: string
    participants?: string[] // full list of emails to replace
  }
): Promise<void> {
  try {
    const { zohoZuid } = useSettingsStore.getState()
    if (!zohoZuid) {
      throw new Error('User ZUID is missing in settings. Please reconnect in Settings first.')
    }

    const sessionUpdate: any = {
      presenter: Number(zohoZuid), // Always required even on update
    }

    if (meetingData.topic !== undefined) sessionUpdate.topic = meetingData.topic
    if (meetingData.startTime !== undefined) sessionUpdate.startTime = formatZohoDate(meetingData.startTime)
    if (meetingData.duration !== undefined) sessionUpdate.duration = meetingData.duration * 60 * 1000
    if (meetingData.timezone !== undefined) sessionUpdate.timezone = meetingData.timezone

    // Replaces all existing participants
    if (meetingData.participants !== undefined) {
      sessionUpdate.participants = meetingData.participants.map(email => ({ email }))
    }

    const payload = { session: sessionUpdate }

    const res = await makeAuthorizedCall(`https://meeting.zoho.in/api/v2/${zsoid}/sessions/${meetingKey}.json`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    })

    await parseResponseJson(res)
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    console.error(`[FI-MOM Zoho] updateMeeting failed: ${errMsg}`)
    throw err
  }
}

/**
 * Deletes a scheduled Zoho Meeting session.
 * @param zsoid Organization ID.
 * @param meetingKey Unique meeting key.
 */
export async function deleteMeeting(zsoid: string, meetingKey: string): Promise<void> {
  try {
    const res = await makeAuthorizedCall(`https://meeting.zoho.in/api/v2/${zsoid}/sessions/${meetingKey}.json`, {
      method: 'DELETE',
    })
    await parseResponseJson(res)
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    console.error(`[FI-MOM Zoho] deleteMeeting failed: ${errMsg}`)
    throw err
  }
}

/**
 * Clear in-memory token cache (used on disconnect).
 */
export function clearTokenCache(): void {
  accessToken = null
  accessTokenExpiresAt = null
}

/**
 * Test OAuth credentials and retrieve user context.
 */
export async function testConnection(): Promise<{ ok: boolean; user?: ZohoUser; error?: string }> {
  try {
    const user = await getUserDetails()
    return { ok: true, user }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err)
    return { ok: false, error: errMsg }
  }
}

