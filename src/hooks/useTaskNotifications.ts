import { useEffect, useRef } from 'react'
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification'
import { useTaskStore } from '../store/taskStore'

export function useTaskNotifications() {
  const notifiedTasks = useRef<Set<string>>(new Set())

  useEffect(() => {
    let interval: NodeJS.Timeout

    const checkNotifications = async () => {
      let permissionGranted = await isPermissionGranted()
      if (!permissionGranted) {
        const permission = await requestPermission()
        permissionGranted = permission === 'granted'
      }
      if (!permissionGranted) return

      const { tasks } = useTaskStore.getState()
      const now = Date.now()

      tasks.forEach(task => {
        if (task.status === 'completed' || !task.dueDate) return
        
        // Don't notify if already notified in this session
        if (notifiedTasks.current.has(task.id)) return

        const dueTime = new Date(task.dueDate).getTime()
        const timeUntilDue = dueTime - now

        // Notify 15 minutes before due date
        if (timeUntilDue > 0 && timeUntilDue <= 15 * 60 * 1000) {
          sendNotification({
            title: 'Upcoming MOM Task',
            body: `Your task "${task.title}" is due in ${Math.ceil(timeUntilDue / 60000)} minutes.`,
          })
          notifiedTasks.current.add(task.id)
        }
      })
    }

    // Check immediately, then every 1 minute
    checkNotifications()
    interval = setInterval(checkNotifications, 60000)

    return () => clearInterval(interval)
  }, [])
}
