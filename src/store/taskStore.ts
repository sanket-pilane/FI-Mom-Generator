import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type TaskStatus = 'todo' | 'in_progress' | 'completed'

export interface MOMTask {
  id: string
  title: string
  description?: string
  dueDate: string | null // ISO format string
  status: TaskStatus
  meetingId?: string
  order: number
  createdAt: number
  completedAt?: number
}

interface TaskState {
  tasks: MOMTask[]
  addTask: (task: Omit<MOMTask, 'id' | 'createdAt' | 'status' | 'order'>) => void
  updateTask: (id: string, updates: Partial<MOMTask>) => void
  deleteTask: (id: string) => void
  toggleTaskStatus: (id: string) => void
  setTaskStatus: (id: string, status: TaskStatus) => void
  reorderTask: (id: string, targetStatus: TaskStatus, targetIndex: number) => void
  clearCompleted: () => void
  cleanupOldTasks: () => void
  clearTasks: () => void
}

export const useTaskStore = create<TaskState>()(
  persist(
    (set) => ({
      tasks: [],
      
      addTask: (task) => set((state) => {
        const isDuplicate = state.tasks.some(
          t => t.title.toLowerCase().trim() === task.title.toLowerCase().trim() && t.meetingId === task.meetingId
        )
        if (isDuplicate) return state

        return {
          tasks: [
            {
              ...task,
              id: crypto.randomUUID(),
              createdAt: Date.now(),
              status: 'todo',
              order: getTopOrder(state.tasks, 'todo'),
            },
            ...state.tasks
          ]
        }
      }),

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
            return { ...t, status: isCompleted ? 'completed' : 'todo', completedAt: isCompleted ? Date.now() : undefined }
          }
          return t
        })
      })),

      setTaskStatus: (id, status) => set((state) => ({
        tasks: state.tasks.map((t) => {
          if (t.id !== id) return t
          return {
            ...t,
            status,
            order: getTopOrder(state.tasks.filter(task => task.id !== id), status),
            completedAt: status === 'completed' ? Date.now() : undefined,
          }
        })
      })),

      reorderTask: (id, targetStatus, targetIndex) => set((state) => {
        const moving = state.tasks.find(task => task.id === id)
        if (!moving) return state

        const sameStatus = moving.status === targetStatus
        const sourceTasks = sortTasks(state.tasks.filter(task => task.status === moving.status && task.id !== id))
        const targetTasks = sameStatus
          ? sourceTasks
          : sortTasks(state.tasks.filter(task => task.status === targetStatus))

        const insertIndex = Math.max(0, Math.min(targetIndex, targetTasks.length))
        const movedTask: MOMTask = {
          ...moving,
          status: targetStatus,
          completedAt: targetStatus === 'completed' ? moving.completedAt ?? Date.now() : undefined,
        }

        const nextTargetTasks = [...targetTasks]
        nextTargetTasks.splice(insertIndex, 0, movedTask)

        const normalizedTarget = normalizeOrders(nextTargetTasks)
        const normalizedSource = sameStatus ? [] : normalizeOrders(sourceTasks)

        return {
          tasks: state.tasks.map(task => {
            if (task.id === id) {
              return normalizedTarget.find(item => item.id === id) ?? movedTask
            }

            if (!sameStatus && task.status === moving.status) {
              return normalizedSource.find(item => item.id === task.id) ?? task
            }

            if (task.status === targetStatus) {
              return normalizedTarget.find(item => item.id === task.id) ?? task
            }

            return task
          })
        }
      }),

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

      clearTasks: () => set({ tasks: [] }),
    }),
    {
      name: 'mom-ai-tasks',
      version: 3,
      migrate: (persistedState: any, version) => {
        if (!persistedState?.tasks) return persistedState

        if (version < 2) {
          persistedState.tasks = persistedState.tasks.map((task: any, index: number) => ({
            ...task,
            status: task.status === 'completed' ? 'completed' : 'todo',
            order: typeof task.order === 'number' && !isNaN(task.order) ? task.order : index,
          }))
        }

        if (version < 3) {
          persistedState.tasks = persistedState.tasks.map((task: any, index: number) => ({
            ...task,
            order: typeof task.order === 'number' && !isNaN(task.order) ? task.order : index,
          }))
        }

        return persistedState
      },
    }
  )
)

function sortTasks(tasks: MOMTask[]) {
  return [...tasks].sort((a, b) => {
    const aOrd = typeof a.order === 'number' && !isNaN(a.order) ? a.order : 0
    const bOrd = typeof b.order === 'number' && !isNaN(b.order) ? b.order : 0
    return aOrd - bOrd || b.createdAt - a.createdAt
  })
}

function normalizeOrders(tasks: MOMTask[]) {
  return tasks.map((task, index) => ({ ...task, order: index }))
}

function getTopOrder(tasks: MOMTask[], status: TaskStatus) {
  const statusTasks = tasks.filter(task => task.status === status)
  const orders = statusTasks.map(t => t.order).filter(o => typeof o === 'number' && !isNaN(o))
  if (orders.length === 0) return 0
  return Math.min(...orders) - 1
}
