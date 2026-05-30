import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface ThreadNode {
  id: string
  meetingId?: string // references MeetingRecord.id (if linked to a real meeting)
  label: string
  x: number
  y: number
}

export interface ThreadLink {
  id: string
  source: string // node ID
  target: string // node ID
  label?: string // custom label
}

export interface MeetingThread {
  id: string
  title: string
  description: string
  nodes: ThreadNode[]
  links: ThreadLink[]
  createdAt: number
  updatedAt: number
}

interface ThreadState {
  threads: MeetingThread[]
  activeThreadId: string | null
  createThread: (title: string, description: string) => string
  updateThread: (id: string, patch: Partial<MeetingThread>) => void
  deleteThread: (id: string) => void
  addNode: (threadId: string, node: Omit<ThreadNode, 'id'>) => string
  updateNodePosition: (threadId: string, nodeId: string, x: number, y: number) => void
  deleteNode: (threadId: string, nodeId: string) => void
  addLink: (threadId: string, source: string, target: string) => void
  deleteLink: (threadId: string, linkId: string) => void
  updateLinkLabel: (threadId: string, linkId: string, label: string) => void
  setActiveThreadId: (id: string | null) => void
  clearThreads: () => void
}

export const useThreadStore = create<ThreadState>()(
  persist(
    (set) => ({
      threads: [],
      activeThreadId: null,

      createThread: (title, description) => {
        const id = crypto.randomUUID()
        const now = Date.now()
        set(state => ({
          threads: [
            {
              id,
              title,
              description,
              nodes: [],
              links: [],
              createdAt: now,
              updatedAt: now,
            },
            ...state.threads,
          ],
        }))
        return id
      },

      updateThread: (id, patch) => set(state => ({
        threads: state.threads.map(t =>
          t.id === id ? { ...t, ...patch, updatedAt: Date.now() } : t
        )
      })),

      deleteThread: (id) => set(state => ({
        threads: state.threads.filter(t => t.id !== id),
        activeThreadId: state.activeThreadId === id ? null : state.activeThreadId
      })),

      addNode: (threadId, node) => {
        const id = crypto.randomUUID()
        set(state => ({
          threads: state.threads.map(t => {
            if (t.id !== threadId) return t
            return {
              ...t,
              nodes: [...t.nodes, { ...node, id }],
              updatedAt: Date.now(),
            }
          })
        }))
        return id
      },

      updateNodePosition: (threadId, nodeId, x, y) => set(state => ({
        threads: state.threads.map(t => {
          if (t.id !== threadId) return t
          return {
            ...t,
            nodes: t.nodes.map(n => n.id === nodeId ? { ...n, x, y } : n),
            updatedAt: Date.now(),
          }
        })
      })),

      deleteNode: (threadId, nodeId) => set(state => ({
        threads: state.threads.map(t => {
          if (t.id !== threadId) return t
          return {
            ...t,
            nodes: t.nodes.filter(n => n.id !== nodeId),
            links: t.links.filter(l => l.source !== nodeId && l.target !== nodeId),
            updatedAt: Date.now(),
          }
        })
      })),

      addLink: (threadId, source, target) => set(state => ({
        threads: state.threads.map(t => {
          if (t.id !== threadId) return t
          // Avoid duplicate links
          if (t.links.some(l => l.source === source && l.target === target)) return t
          const linkId = crypto.randomUUID()
          return {
            ...t,
            links: [...t.links, { id: linkId, source, target }],
            updatedAt: Date.now(),
          }
        })
      })),

      deleteLink: (threadId, linkId) => set(state => ({
        threads: state.threads.map(t => {
          if (t.id !== threadId) return t
          return {
            ...t,
            links: t.links.filter(l => l.id !== linkId),
            updatedAt: Date.now(),
          }
        })
      })),

      updateLinkLabel: (threadId, linkId, label) => set(state => ({
        threads: state.threads.map(t => {
          if (t.id !== threadId) return t
          return {
            ...t,
            links: t.links.map(l => l.id === linkId ? { ...l, label } : l),
            updatedAt: Date.now(),
          }
        })
      })),

      setActiveThreadId: (id) => set({ activeThreadId: id }),

      clearThreads: () => set({ threads: [], activeThreadId: null }),
    }),
    { name: 'mom-ai-meeting-threads' }
  )
)
