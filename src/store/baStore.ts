import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

export type RequirementType = 'Functional' | 'Business Rule' | 'Non-Functional' | 'Integration' | 'Out of Scope'

export interface BAContext {
  projectName: string
  clientName: string
  moduleDiscussed: string
  agendaTopics: string  // comma-separated topics to track coverage
  knownRequirements: string
}

export interface CapturedRequirement {
  id: string
  text: string
  type: RequirementType
  status: 'pending' | 'accepted' | 'rejected'
  source: string
}

interface BAState {
  context: BAContext | null
  acceptedRequirements: CapturedRequirement[]
  pendingRequirements: CapturedRequirement[]
  isAnalyzing: boolean
  lastAnalyzedSegmentCount: number
  setContext: (ctx: BAContext) => void
  clearBA: () => void
  acceptRequirement: (id: string, editedText?: string) => void
  rejectRequirement: (id: string) => void
  editPendingRequirement: (id: string, text: string) => void
  mergePendingRequirements: (reqs: CapturedRequirement[]) => void
  setAnalyzing: (v: boolean) => void
  setLastAnalyzedSegmentCount: (n: number) => void
}

export const useBAStore = create<BAState>()(
  persist(
    (set) => ({
      context: null,
      acceptedRequirements: [],
      pendingRequirements: [],
      isAnalyzing: false,
      lastAnalyzedSegmentCount: 0,

      setContext: (ctx) => set({ context: ctx }),

      clearBA: () => set({
        context: null,
        acceptedRequirements: [],
        pendingRequirements: [],
        isAnalyzing: false,
        lastAnalyzedSegmentCount: 0,
      }),

      acceptRequirement: (id, editedText) => set(state => {
        const req = state.pendingRequirements.find(r => r.id === id)
        if (!req) return state
        const accepted: CapturedRequirement = { ...req, status: 'accepted', text: editedText ?? req.text }
        return {
          acceptedRequirements: [...state.acceptedRequirements.filter(r => r.id !== id), accepted],
          pendingRequirements: state.pendingRequirements.filter(r => r.id !== id),
        }
      }),

      rejectRequirement: (id) => set(state => ({
        pendingRequirements: state.pendingRequirements.filter(r => r.id !== id),
      })),

      editPendingRequirement: (id, text) => set(state => ({
        pendingRequirements: state.pendingRequirements.map(r => r.id === id ? { ...r, text } : r),
      })),

      mergePendingRequirements: (reqs) => set(state => {
        const existingIds = new Set([
          ...state.acceptedRequirements.map(r => r.id),
          ...state.pendingRequirements.map(r => r.id),
        ])
        const newReqs = reqs.filter(r => !existingIds.has(r.id))
        if (newReqs.length === 0) return state
        return { pendingRequirements: [...state.pendingRequirements, ...newReqs] }
      }),

      setAnalyzing: (v) => set({ isAnalyzing: v }),

      setLastAnalyzedSegmentCount: (n) => set({ lastAnalyzedSegmentCount: n }),
    }),
    {
      name: 'fi-mom-ba-session',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        context: s.context,
        acceptedRequirements: s.acceptedRequirements,
      }),
    }
  )
)
