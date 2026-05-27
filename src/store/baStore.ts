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
  priority?: 'Must' | 'Should' | 'Could' | "Won't"
  confidence?: number // 0-1 LLM confidence score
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

function trigramSimilarity(a: string, b: string): number {
  const trigrams = (s: string) => {
    const t = new Set<string>()
    const norm = s.toLowerCase().replace(/[^a-z0-9 ]/g, '')
    for (let i = 0; i <= norm.length - 3; i++) t.add(norm.slice(i, i + 3))
    return t
  }
  const setA = trigrams(a), setB = trigrams(b)
  let intersection = 0
  setA.forEach(t => { if (setB.has(t)) intersection++ })
  return intersection / Math.max(setA.size, setB.size, 1)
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
        const allTexts = [
          ...state.acceptedRequirements.map(r => r.text),
          ...state.pendingRequirements.map(r => r.text),
        ]
        const newReqs = reqs.filter(r => {
          if (existingIds.has(r.id)) return false
          // Trigram text similarity dedup
          return !allTexts.some(existing => trigramSimilarity(r.text, existing) > 0.7)
        })
        if (newReqs.length === 0) return state
        // Sort by confidence descending so BA sees high-signal items first
        const sorted = [...state.pendingRequirements, ...newReqs].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))
        return { pendingRequirements: sorted }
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
