import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface Attendee { name: string; role: string }

export type AppTheme = 'light' | 'dark' | 'purple'
export type LLMProvider = 'gemini' | 'groq'

interface SettingsState {
  deepgramApiKey: string
  geminiApiKey: string
  geminiModel: string
  llmProvider: LLMProvider
  groqApiKey: string
  groqModel: string
  defaultAttendees: Attendee[]
  domainTerms: string[]
  confidenceThreshold: number
  autoStart: boolean
  language: string
  theme: AppTheme
  updateSettings: (patch: Partial<SettingsState>) => void
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      deepgramApiKey: '',
      geminiApiKey: '',
      geminiModel: 'gemini-2.0-flash',
      llmProvider: 'gemini',
      groqApiKey: '',
      groqModel: 'llama-3.3-70b-versatile',
      defaultAttendees: [],
      domainTerms: [],
      confidenceThreshold: 0.75,
      autoStart: true,
      language: 'en-IN',
      theme: 'dark',
      updateSettings: (patch) => set(patch)
    }),
    { name: 'mom-ai-settings' }
  )
)
