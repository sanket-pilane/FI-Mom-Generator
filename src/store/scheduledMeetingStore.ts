import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { supabase, isSupabaseConfigured } from '../lib/supabase'

export interface ScheduledMeetingAttendee {
  name: string
  email?: string
}

export interface ScheduledMeeting {
  id: string
  title: string
  description?: string
  startTime: string // ISO format
  meetingLink: string
  platform: string
  organizer?: string
  attendees: ScheduledMeetingAttendee[]
  synced: boolean
  createdAt: number
}

interface ScheduledMeetingState {
  meetings: ScheduledMeeting[]
  lastFetchedAt: number | null
  addMeeting: (payload: Omit<ScheduledMeeting, 'id' | 'synced' | 'createdAt'>) => string | null
  removeMeeting: (id: string) => void
  markSynced: (id: string) => void
  clearPast: () => void
  setMeetings: (meetings: ScheduledMeeting[]) => void
  syncToSupabase: (userId: string) => Promise<void>
  fetchFromSupabase: (userId: string) => Promise<void>
}

const TABLE_NAME = 'scheduled_meetings'

function isTodayOrFuture(isoStr: string): boolean {
  const d = new Date(isoStr)
  const now = new Date()
  // Consider meetings from today (start of day) and forward
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return d >= startOfToday
}

export const useScheduledMeetingStore = create<ScheduledMeetingState>()(
  persist(
    (set, get) => ({
      meetings: [],
      lastFetchedAt: null,

      addMeeting: (payload) => {
        const meetings = get().meetings
        
        // Looser deduplication: match same link or same title on the same day within 30 minutes
        const payloadTime = new Date(payload.startTime).getTime()
        const existingIndex = meetings.findIndex(m => {
          const mTime = new Date(m.startTime).getTime()
          const timeDiffMin = Math.abs(payloadTime - mTime) / (1000 * 60)
          
          const isSameLink = m.meetingLink && payload.meetingLink && 
                             (m.meetingLink === payload.meetingLink ||
                              m.meetingLink.replace(/\/$/, '') === payload.meetingLink.replace(/\/$/, ''))
          
          const isSameTitle = m.title.trim().toLowerCase() === payload.title.trim().toLowerCase()
          
          return (isSameLink || isSameTitle) && timeDiffMin < 30
        })

        if (existingIndex !== -1) {
          const existing = meetings[existingIndex]
          
          // Merge attendees list (de-duplicate by email or name)
          const mergedAttendees = [...existing.attendees]
          payload.attendees.forEach(pa => {
            const has = mergedAttendees.some(ma => {
              if (ma.email && pa.email) return ma.email.toLowerCase() === pa.email.toLowerCase()
              return ma.name.toLowerCase() === pa.name.toLowerCase()
            })
            if (!has) mergedAttendees.push(pa)
          })

          // Prefer a longer/more descriptive link over base link
          const isPayloadLinkValid = payload.meetingLink && 
                                     !payload.meetingLink.endsWith('zoho.in') && 
                                     !payload.meetingLink.endsWith('zoho.com') && 
                                     !payload.meetingLink.endsWith('zoom.us') && 
                                     !payload.meetingLink.endsWith('meet.google.com')
          
          const preferNewLink = isPayloadLinkValid && 
                                (!existing.meetingLink || existing.meetingLink.length < payload.meetingLink.length)

          const updated: ScheduledMeeting = {
            ...existing,
            title: payload.title || existing.title,
            description: payload.description || existing.description,
            startTime: payload.startTime, // keep newest scanned start time
            meetingLink: preferNewLink ? payload.meetingLink : (existing.meetingLink || payload.meetingLink),
            platform: payload.platform || existing.platform,
            organizer: payload.organizer || existing.organizer,
            attendees: mergedAttendees,
            synced: false, // flag for re-sync
          }

          const updatedMeetings = [...meetings]
          updatedMeetings[existingIndex] = updated
          
          set({
            meetings: updatedMeetings
              .filter(m => isTodayOrFuture(m.startTime))
              .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
          })
          
          return null // Return null to indicate it was quietly updated, preventing new toasts
        }

        const id = crypto.randomUUID()
        const meeting: ScheduledMeeting = {
          ...payload,
          id,
          synced: false,
          createdAt: Date.now(),
        }
        set(state => ({
          meetings: [meeting, ...state.meetings]
            .filter(m => isTodayOrFuture(m.startTime))
            .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
        }))
        return id
      },

      removeMeeting: (id) => set(state => ({
        meetings: state.meetings.filter(m => m.id !== id)
      })),

      markSynced: (id) => set(state => ({
        meetings: state.meetings.map(m =>
          m.id === id ? { ...m, synced: true } : m
        )
      })),

      clearPast: () => set(state => ({
        meetings: state.meetings.filter(m => isTodayOrFuture(m.startTime))
      })),

      setMeetings: (meetings) => set({ meetings }),

      syncToSupabase: async (userId: string) => {
        if (!isSupabaseConfigured) return
        const unsynced = get().meetings.filter(m => !m.synced)
        for (const m of unsynced) {
          try {
            const { error } = await supabase
              .from(TABLE_NAME)
              .upsert({
                id: m.id,
                user_id: userId,
                title: m.title,
                description: m.description || null,
                start_time: m.startTime,
                meeting_link: m.meetingLink,
                platform: m.platform,
                organizer: m.organizer || null,
                attendees: m.attendees,
              }, { onConflict: 'id' })
            
            if (!error) {
              get().markSynced(m.id)
            } else {
              console.warn('[ScheduledMeetings] Sync error:', error.message)
            }
          } catch (err) {
            console.warn('[ScheduledMeetings] Sync exception:', err)
          }
        }
      },

      fetchFromSupabase: async (userId: string) => {
        if (!isSupabaseConfigured) return
        try {
          const startOfToday = new Date()
          startOfToday.setHours(0, 0, 0, 0)

          const { data, error } = await supabase
            .from(TABLE_NAME)
            .select('*')
            .eq('user_id', userId)
            .gte('start_time', startOfToday.toISOString())
            .order('start_time', { ascending: true })
          
          if (error) {
            console.warn('[ScheduledMeetings] Fetch error:', error.message)
            return
          }

          if (data && data.length > 0) {
            const mapped: ScheduledMeeting[] = data.map((row: any) => ({
              id: row.id,
              title: row.title,
              description: row.description || undefined,
              startTime: row.start_time,
              meetingLink: row.meeting_link,
              platform: row.platform,
              organizer: row.organizer || undefined,
              attendees: row.attendees || [],
              synced: true,
              createdAt: new Date(row.created_at).getTime(),
            }))

            // Merge with local, preferring newer
            const localMap = new Map(get().meetings.map(m => [`${m.meetingLink}|${m.startTime}`, m]))
            for (const cloud of mapped) {
              const key = `${cloud.meetingLink}|${cloud.startTime}`
              if (!localMap.has(key)) {
                localMap.set(key, cloud)
              }
            }
            const merged = Array.from(localMap.values())
              .filter(m => isTodayOrFuture(m.startTime))
              .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())

            set({ meetings: merged, lastFetchedAt: Date.now() })
          }
        } catch (err) {
          console.warn('[ScheduledMeetings] Fetch exception:', err)
        }
      },
    }),
    { name: 'mom-ai-scheduled-meetings' }
  )
)
