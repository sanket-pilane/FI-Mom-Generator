import { create } from 'zustand'
import type { User, Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

const SUPABASE_CONFIGURED = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)

// localStorage keys for all Zustand persist stores — cleared on user change to prevent data bleed
const DATA_STORE_KEYS = [
  'mom-ai-meetings',
  'mom-ai-tasks',
  'mom-ai-transcript',
  'fi-mom-workflow',
  'fi-mom-generated-moms',
  'fi-mom-ba-session',
]
const USER_ID_KEY = 'fi-mom-active-user-id'

function clearDataStores() {
  DATA_STORE_KEYS.forEach(key => localStorage.removeItem(key))
  localStorage.removeItem(USER_ID_KEY)
}

interface AuthState {
  user: User | null
  session: Session | null
  initialized: boolean
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signUp: (email: string, password: string, fullName: string, organization?: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  forgotPassword: (email: string) => Promise<{ error: string | null }>
  signInWithGoogle: () => Promise<{ error: string | null }>
  initialize: () => () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  session: null,
  initialized: !SUPABASE_CONFIGURED,

  signIn: async (email, password) => {
    if (!SUPABASE_CONFIGURED) return { error: null }
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) return { error: error.message }
      set({ user: data.user, session: data.session })
      return { error: null }
    } catch {
      return { error: 'Network error. Please try again.' }
    }
  },

  signUp: async (email, password, fullName, organization) => {
    if (!SUPABASE_CONFIGURED) return { error: null }
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName, organization: organization || '' } },
      })
      if (error) return { error: error.message }
      set({ user: data.user, session: data.session })
      return { error: null }
    } catch {
      return { error: 'Network error. Please try again.' }
    }
  },

  signOut: async () => {
    if (!SUPABASE_CONFIGURED) return
    clearDataStores()
    await supabase.auth.signOut()
    set({ user: null, session: null })
  },

  forgotPassword: async (email) => {
    if (!SUPABASE_CONFIGURED) return { error: null }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email)
      if (error) return { error: error.message }
      return { error: null }
    } catch {
      return { error: 'Network error. Please try again.' }
    }
  },

  signInWithGoogle: async () => {
    if (!SUPABASE_CONFIGURED) return { error: 'Supabase not configured' }
    try {
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google' })
      if (error) return { error: error.message }
      return { error: null }
    } catch {
      return { error: 'Google auth not configured' }
    }
  },

  initialize: () => {
    if (!SUPABASE_CONFIGURED) {
      set({ initialized: true })
      return () => {}
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      const sessionUserId = session?.user?.id
      const storedUserId = localStorage.getItem(USER_ID_KEY)

      // Different user from last session → wipe local data before mounting stores
      if (sessionUserId && storedUserId && storedUserId !== sessionUserId) {
        clearDataStores()
      }
      if (sessionUserId) {
        localStorage.setItem(USER_ID_KEY, sessionUserId)
      }

      set({ session, user: session?.user ?? null, initialized: true })
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const prevUserId = useAuthStore.getState().user?.id
      const newUserId = session?.user?.id

      // User switched mid-session without explicit sign-out
      if (newUserId && prevUserId && newUserId !== prevUserId) {
        clearDataStores()
      }
      if (newUserId) {
        localStorage.setItem(USER_ID_KEY, newUserId)
      }

      set({ session, user: session?.user ?? null })
    })

    return () => subscription.unsubscribe()
  },
}))
