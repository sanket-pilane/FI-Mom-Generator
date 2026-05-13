import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface MOMTask {
  id: string
  title: string
  description?: string
  dueDate: string | null // ISO format string
  status: 'open' | 'completed'
  meetingId?: string
  createdAt: number
  completedAt?: number
}

interface TaskState {
  tasks: MOMTask[]
  addTask: (task: Omit<MOMTask, 'id' | 'createdAt' | 'status'>) => void
  updateTask: (id: string, updates: Partial<MOMTask>) => void
  deleteTask: (id: string) => void
  toggleTaskStatus: (id: string) => void
  clearCompleted: () => void
  cleanupOldTasks: () => void
}

export const useTaskStore = create<TaskState>()(
  persist(
    (set) => ({
      tasks: [],
      
      addTask: (task) => set((state) => ({
        tasks: [
          {
            ...task,
            id: crypto.randomUUID(),
            createdAt: Date.now(),
            status: 'open'
          },
          ...state.tasks
        ]
      })),

      updateTask: (id, updates) => set((state) => ({
        tasks: state.tasks.map((t) => (t.id === id ? { ...t, ...updates } : t))
      })),

      deleteTask: (id) => set((state) => ({
        tasks: state.tasks.filter((t) => t.id !== id)
      })),

      toggleTaskStatus: (id) => set((state) => ({
        tasks: state.tasks.map((t) => {
          if (t.id === id) {
            const isCompleted = t.status !== 'completed'
            return { ...t, status: isCompleted ? 'completed' : 'open', completedAt: isCompleted ? Date.now() : undefined }
          }
          return t
        })
      })),

      clearCompleted: () => set((state) => ({
        tasks: state.tasks.filter((t) => t.status !== 'completed')
      })),

      cleanupOldTasks: () => set((state) => {
        const now = Date.now()
        const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000
        return {
          tasks: state.tasks.filter(t => 
            t.status !== 'completed' || !t.completedAt || (now - t.completedAt < SEVEN_DAYS)
          )
        }
      }),
    }),
    {
      name: 'mom-ai-tasks',
      version: 1,
    }
  )
)
