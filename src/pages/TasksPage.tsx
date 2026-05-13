import { useState } from 'react'
import { useTaskStore, type MOMTask } from '../store/taskStore'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CheckCircle2, Circle, Trash2, Plus, Clock, LayoutList } from 'lucide-react'
import { toast } from 'sonner'
import { motion, AnimatePresence } from 'framer-motion'

export default function TasksPage() {
  return (
    <div className="h-full overflow-auto bg-gradient-to-br from-background via-background to-muted/20">
      <div className="mx-auto w-full max-w-4xl space-y-6 px-6 py-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400">
            <LayoutList className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h1 className="text-2xl font-bold tracking-tight">Action Items</h1>
            <p className="text-sm text-muted-foreground">Manage and track your meeting follow-ups and personal tasks.</p>
          </div>
        </div>

        <TaskList />
      </div>
    </div>
  )
}

function TaskList() {
  const { tasks, addTask } = useTaskStore()
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskDue, setNewTaskDue] = useState('')

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTaskTitle.trim()) return
    addTask({ title: newTaskTitle.trim(), dueDate: newTaskDue || null })
    setNewTaskTitle('')
    setNewTaskDue('')
    toast.success('Task created')
  }

  const openTasks = tasks.filter(t => t.status === 'open')
  const completedTasks = tasks.filter(t => t.status === 'completed')

  const handleCopySummary = () => {
    if (openTasks.length === 0) {
      toast.info('No open tasks to copy.')
      return
    }
    const text = openTasks.map(t => {
      let line = `- [ ] ${t.title}`
      if (t.dueDate) {
        line += ` *(Due: ${new Date(t.dueDate).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric' })})*`
      }
      return line
    }).join('\n')
    
    const header = `**Open Action Items**\n`
    navigator.clipboard.writeText(header + text)
      .then(() => toast.success('Copied formatted tasks to clipboard'))
      .catch(() => toast.error('Failed to copy'))
  }

  return (
    <div className="space-y-8 mt-8">
      <motion.form 
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        onSubmit={handleAdd} 
        className="flex flex-col sm:flex-row gap-3 rounded-2xl border border-border/50 bg-card p-4 shadow-sm"
      >
        <Input 
          placeholder="What needs to be done?" 
          value={newTaskTitle} 
          onChange={e => setNewTaskTitle(e.target.value)} 
          className="flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0 text-base px-2"
        />
        <div className="flex gap-2 sm:border-l sm:border-border sm:pl-3">
          <Input
            type="datetime-local"
            value={newTaskDue}
            onChange={e => setNewTaskDue(e.target.value)}
            className="w-auto border-0 bg-transparent shadow-none text-muted-foreground focus-visible:ring-0 text-sm"
          />
          <Button type="submit" size="sm" className="rounded-xl px-4 bg-violet-600 hover:bg-violet-700 text-white shadow-md shadow-violet-500/20">
            <Plus className="h-4 w-4 mr-1.5" /> Add
          </Button>
        </div>
      </motion.form>

      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Open Tasks ({openTasks.length})</h2>
          {openTasks.length > 0 && (
            <Button variant="ghost" size="sm" onClick={handleCopySummary} className="h-7 text-xs text-violet-600 hover:bg-violet-50 hover:text-violet-700 dark:text-violet-400 dark:hover:bg-violet-900/20">
              Copy for Slack
            </Button>
          )}
        </div>
        <div className="space-y-2">
          <AnimatePresence mode="popLayout">
            {openTasks.length === 0 ? (
              <motion.p 
                initial={{ opacity: 0 }} 
                animate={{ opacity: 1 }} 
                exit={{ opacity: 0 }}
                className="text-sm text-muted-foreground italic px-1"
              >
                You're all caught up! No open tasks.
              </motion.p>
            ) : (
              openTasks.map(task => <TaskItem key={task.id} task={task} />)
            )}
          </AnimatePresence>
        </div>
      </div>

      {completedTasks.length > 0 && (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="space-y-4 pt-8"
        >
          <h2 className="text-xs font-bold text-muted-foreground uppercase tracking-widest px-1">Completed ({completedTasks.length})</h2>
          <div className="space-y-2">
            <AnimatePresence mode="popLayout">
              {completedTasks.map(task => <TaskItem key={task.id} task={task} />)}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </div>
  )
}

function TaskItem({ task }: { task: MOMTask }) {
  const { toggleTaskStatus, deleteTask } = useTaskStore()
  const isCompleted = task.status === 'completed'

  return (
    <motion.div 
      layout
      initial={{ opacity: 0, scale: 0.95, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: -10, transition: { duration: 0.2 } }}
      transition={{ duration: 0.2 }}
      className={`group flex items-center justify-between gap-3 p-4 rounded-2xl border transition-all duration-300 ${isCompleted ? 'bg-muted/30 border-transparent opacity-60' : 'bg-card border-border/60 hover:border-violet-500/30 hover:shadow-md hover:shadow-violet-500/5'}`}
    >
      <div className="flex items-center gap-4 min-w-0 flex-1">
        <button 
          onClick={() => toggleTaskStatus(task.id)} 
          className="text-muted-foreground hover:text-violet-600 dark:hover:text-violet-400 transition-colors shrink-0 outline-none"
        >
          {isCompleted ? <CheckCircle2 className="h-6 w-6 text-emerald-500" /> : <Circle className="h-6 w-6" />}
        </button>
        <div className="min-w-0">
          <p className={`text-[15px] font-medium truncate transition-all duration-300 ${isCompleted ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
            {task.title}
          </p>
          {task.dueDate && (
            <p className={`text-xs flex items-center gap-1.5 mt-1 transition-colors duration-300 ${isCompleted ? 'text-muted-foreground/60' : 'text-violet-600/70 dark:text-violet-400/70'}`}>
              <Clock className="h-3.5 w-3.5" /> {new Date(task.dueDate).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        <Button 
          variant="ghost" 
          size="icon" 
          onClick={() => deleteTask(task.id)} 
          className="h-9 w-9 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </motion.div>
  )
}
