import { useState, useEffect } from 'react'
import { useTranscriptStore } from '../store/transcriptStore'
import { useTaskStore } from '../store/taskStore'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Bot, Zap } from 'lucide-react'
import { toast } from 'sonner'

export function LiveInsightsWidget() {
  const { insights, removeInsight, addNote } = useTranscriptStore()
  const addTask = useTaskStore(s => s.addTask)

  const [localDue, setLocalDue] = useState('')

  // Show only the oldest insight, one at a time so it's not overwhelming
  const insight = insights[0]

  useEffect(() => {
    if (insight && insight.type === 'task') {
       if (insight.dueDate) {
          try {
             const d = new Date(insight.dueDate)
             const tzOffset = d.getTimezoneOffset() * 60000
             const localISOTime = new Date(d.getTime() - tzOffset).toISOString().slice(0,16)
             setLocalDue(localISOTime)
          } catch {
             setLocalDue('')
          }
       } else {
         setLocalDue('')
       }
    }
  }, [insight?.id, insight?.dueDate, insight?.type])

  if (!insight) return null

  const handleDismiss = () => {
    removeInsight(insight.id)
  }

  const handleAction = () => {
    if (insight.type === 'task') {
      addTask({ title: insight.text, dueDate: localDue ? new Date(localDue).toISOString() : null })
      toast.success('Added to Tasks Tab')
    } else {
      addNote(`Clarification needed: ${insight.text}`, 'user')
      toast.success('Added to Notes')
    }
    removeInsight(insight.id)
  }

  return (
    <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 fixed bottom-32 right-6 z-50 w-80 rounded-lg border border-violet-500/30 bg-card p-4 shadow-xl shadow-violet-900/10">
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/40 dark:text-violet-400">
          {insight.type === 'task' ? <Zap className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
        </div>
        <div className="flex-1">
          <h4 className="text-sm font-semibold">
            {insight.type === 'task' ? 'Action Detected' : 'Ask for Clarification'}
          </h4>
          <p className="mt-1 text-sm text-muted-foreground leading-snug">
            {insight.text}
          </p>
          {insight.type === 'task' && (
            <div className="mt-2">
              <label className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">Due Time (Optional)</label>
              <Input
                type="datetime-local"
                value={localDue}
                onChange={e => setLocalDue(e.target.value)}
                className="mt-1 h-8 text-xs"
              />
            </div>
          )}
          <div className="mt-3 flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={handleDismiss} className="h-8 text-xs text-muted-foreground">
              Dismiss
            </Button>
            <Button size="sm" onClick={handleAction} className="h-8 text-xs bg-violet-600 hover:bg-violet-700 text-white">
              {insight.type === 'task' ? 'Create Task' : 'Add to Notes'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
