import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface Attendee { name: string; role: string }

export type AppTheme = 'light' | 'dark' | 'purple' | 'meeting360'
export type LLMProvider = 'gemini' | 'groq'

export interface SheetsIntegrationConfig {
  enabled: boolean
  webAppUrl: string
  hmacSecret: string
}

const DEFAULT_SHEETS_INTEGRATION: SheetsIntegrationConfig = {
  enabled: false,
  webAppUrl: '',
  hmacSecret: '',
}

export interface SavedParticipant {
  id: string
  name: string
  role: string
  email: string
  hidden?: boolean
}

export interface UserProfile {
  name: string
  email: string
}

interface SettingsState {
  deepgramApiKey: string
  geminiApiKey: string
  geminiModel: string
  geminiRepairModel: string
  geminiLiveModel: string
  llmProvider: LLMProvider
  groqApiKey: string
  groqModel: string
  groqRepairModel: string
  defaultAttendees: Attendee[]
  domainTerms: string[]
  confidenceThreshold: number
  autoStart: boolean
  language: string
  theme: AppTheme
  sheetsIntegration: SheetsIntegrationConfig
  zohoClientId: string
  zohoClientSecret: string
  zohoRefreshToken: string
  zohoZsoid: string
  zohoZuid: string
  savedParticipants: SavedParticipant[]
  userProfile: UserProfile
  updateSettings: (patch: Partial<SettingsState>) => void
  updateSheetsIntegration: (patch: Partial<SheetsIntegrationConfig>) => void
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      deepgramApiKey: '',
      geminiApiKey: '',
      geminiModel: 'gemini-2.5-flash',
      geminiRepairModel: 'gemini-2.5-flash-lite',
      geminiLiveModel: 'gemini-2.5-flash-native-audio-preview-12-2025',
      llmProvider: 'gemini',
      groqApiKey: '',
      groqModel: 'llama-3.3-70b-versatile',
      groqRepairModel: 'llama-3.1-8b-instant',
      defaultAttendees: [],
      domainTerms: [],
      confidenceThreshold: 0.75,
      autoStart: true,
      language: 'en-IN',
      theme: 'dark',
      sheetsIntegration: DEFAULT_SHEETS_INTEGRATION,
      zohoClientId: '',
      zohoClientSecret: '',
      zohoRefreshToken: '',
      zohoZsoid: '',
      zohoZuid: '',
      savedParticipants: [],
      userProfile: { name: '', email: '' },
      updateSettings: (patch) => set(patch),
      updateSheetsIntegration: (patch) => set(state => ({
        sheetsIntegration: { ...state.sheetsIntegration, ...patch },
      })),
    }),
    {
      name: 'mom-ai-settings',
      version: 9,
      migrate: (persistedState: unknown, version: number) => {
        const state = persistedState as Record<string, unknown> | null
        if (!state) return state as never
        if (version < 1 && !state.sheetsIntegration) {
          state.sheetsIntegration = DEFAULT_SHEETS_INTEGRATION
        }
        // v2: drop obsolete tab / templateMode / autoPushOnStop fields from sheetsIntegration
        if (version < 2 && state.sheetsIntegration && typeof state.sheetsIntegration === 'object') {
          const si = state.sheetsIntegration as Record<string, unknown>
          state.sheetsIntegration = {
            enabled: Boolean(si.enabled),
            webAppUrl: typeof si.webAppUrl === 'string' ? si.webAppUrl : '',
            hmacSecret: typeof si.hmacSecret === 'string' ? si.hmacSecret : '',
          }
        }
        // v3: add repair model fields for two-model split
        if (version < 3) {
          if (!state.geminiRepairModel) state.geminiRepairModel = 'gemini-2.5-flash-lite'
          if (!state.groqRepairModel) state.groqRepairModel = 'llama-3.1-8b-instant'
        }
        // v4: add dedicated Gemini Live model for voice sessions
        if (version < 4 && !state.geminiLiveModel) {
          state.geminiLiveModel = 'gemini-2.5-flash-native-audio-preview-12-2025'
        }
        // v7: add Zoho Meeting integration fields
        if (version < 7) {
          state.zohoClientId = ''
          state.zohoClientSecret = ''
          state.zohoRefreshToken = ''
          state.zohoZsoid = ''
        }
        // v8: add zohoZuid field
        if (version < 8) {
          state.zohoZuid = ''
        }
        // v9: add savedParticipants and userProfile
        if (version < 9) {
          state.savedParticipants = []
          state.userProfile = { name: '', email: '' }
        }
        return state as never
      },
    }
  )
)
