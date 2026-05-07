import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface Attendee { name: string; role: string }

interface SettingsState {
  deepgramApiKey: string
  geminiApiKey: string
  defaultAttendees: Attendee[]
  domainTerms: string[]
  confidenceThreshold: number
  autoStart: boolean
  language: string
  updateSettings: (patch: Partial<SettingsState>) => void
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      deepgramApiKey: '',
      geminiApiKey: '',
      defaultAttendees: [],
      domainTerms: [],
      confidenceThreshold: 0.75,
      autoStart: true,
      language: 'en-IN',
      updateSettings: (patch) => set(patch)
    }),
    { name: 'mom-ai-settings' }
  )
)
