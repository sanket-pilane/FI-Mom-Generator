import { type ReactNode, useMemo, useState } from 'react'
import { useMeetingStore } from '../store/meetingStore'
import { useTaskStore, type MOMTask, type TaskStatus } from '../store/taskStore'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, Circle, Clock, GripVertical, LayoutList, LoaderCircle, Plus, Trash2, ArrowLeft, Calendar } from 'lucide-react'
import { toast } from 'sonner'
import { motion, AnimatePresence } from 'framer-motion'

const COLUMNS: Array<{
  status: TaskStatus
  title: string
  description: string
  accent: string
}> = [
  {
    status: 'todo',
    title: 'To Do',
    description: 'Captured next steps',
    accent: 'from-sky-500/70 to-violet-500/70',
  },
  {
    status: 'in_progress',
    title: 'In Progress',
    description: 'Work moving now',
    accent: 'from-teal-400/80 to-cyan-400/80',
  },
  {
    status: 'completed',
    title: 'Done',
    description: 'Closed recent work',
    accent: 'from-emerald-400/80 to-teal-400/80',
  },
]

export default function TasksPage({ onBack }: { onBack?: () => void }) {
  return (
    <div className="page-shell h-full overflow-auto">
      <div className="mx-auto w-full max-w-7xl space-y-6 px-6 py-8">
        <div className="flex items-center gap-3">
          {onBack && (
            <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400 shrink-0">
            <LayoutList className="h-5 w-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="panel-title text-2xl font-bold text-foreground/90 truncate">Action Items</h1>
            <p className="text-sm text-muted-foreground/80 truncate">Drag tasks between columns like sprint board. Keep meeting follow-ups moving.</p>
          </div>
        </div>

        <TaskBoard />
      </div>
    </div>
  )
}

function TaskBoard() {
  const { tasks, addTask, setTaskStatus, reorderTask } = useTaskStore()
  const meetings = useMeetingStore(s => s.meetings)
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskDue, setNewTaskDue] = useState('')
  const [selectedMeetingId, setSelectedMeetingId] = useState<string>('all')
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ status: TaskStatus; index: number | null } | null>(null)

  const tasksByStatus = useMemo(() => {
    const filtered = selectedMeetingId === 'all' 
      ? tasks 
      : tasks.filter(t => t.meetingId === selectedMeetingId)
      
    return {
      todo: sortTasks(filtered.filter(task => task.status === 'todo')),
      in_progress: sortTasks(filtered.filter(task => task.status === 'in_progress')),
      completed: sortTasks(filtered.filter(task => task.status === 'completed')),
    }
  }, [tasks, selectedMeetingId])

  const activeTasks = [...tasksByStatus.todo, ...tasksByStatus.in_progress]

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTaskTitle.trim()) return
    addTask({ title: newTaskTitle.trim(), dueDate: newTaskDue || null })
    setNewTaskTitle('')
    setNewTaskDue('')
    toast.success('Task created')
  }

  const handleCopySummary = () => {
    if (activeTasks.length === 0) {
      toast.info('No active tasks to copy.')
      return
    }

    const text = activeTasks.map(task => {
      const mark = task.status === 'completed' ? 'x' : ' '
      let line = `- [${mark}] ${task.title}`
      if (task.dueDate) {
        line += ` *(Due: ${formatDueDate(task.dueDate)})*`
      }
      if (task.status === 'in_progress') {
        line += ' _(In progress)_'
      }
      return line
    }).join('\n')

    navigator.clipboard.writeText(`**Sprint Board**\n${text}`)
      .then(() => toast.success('Copied sprint board to clipboard'))
      .catch(() => toast.error('Failed to copy'))
  }

  const handleDropToColumn = (status: TaskStatus) => {
    if (!draggingId) return
    const targetTasks = tasksByStatus[status]
    reorderTask(draggingId, status, targetTasks.length)
    setDraggingId(null)
    setDropTarget(null)
  }

  const handleDropToCard = (status: TaskStatus, index: number) => {
    if (!draggingId) return
    reorderTask(draggingId, status, index)
    setDraggingId(null)
    setDropTarget(null)
  }

  return (
    <div className="space-y-6">
      <motion.form
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        onSubmit={handleAdd}
        className="premium-glass flex flex-col gap-3 p-4 lg:flex-row lg:items-center"
      >
        <Input
          placeholder="What needs to be done?"
          value={newTaskTitle}
          onChange={e => setNewTaskTitle(e.target.value)}
          className="flex-1 border-0 bg-transparent shadow-none text-base focus-visible:ring-0"
        />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:border-l lg:border-border/50 lg:pl-4">
          <Input
            type="datetime-local"
            value={newTaskDue}
            onChange={e => setNewTaskDue(e.target.value)}
            className="min-w-0 border-0 bg-transparent text-sm text-muted-foreground shadow-none focus-visible:ring-0 sm:min-w-[15rem]"
          />
          <Button type="submit" size="sm" className="rounded-xl px-4">
            <Plus className="mr-1.5 h-4 w-4" /> Add Task
          </Button>
        </div>
      </motion.form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{tasksByStatus.todo.length} To Do</Badge>
          <Badge variant="outline">{tasksByStatus.in_progress.length} In Progress</Badge>
          <Badge variant="outline">{tasksByStatus.completed.length} Done</Badge>
          
          <div className="h-4 w-px bg-border/50 mx-2" />
          
          <select 
            className="text-xs bg-transparent border-0 text-muted-foreground focus:ring-0 cursor-pointer hover:text-foreground"
            value={selectedMeetingId}
            onChange={(e) => setSelectedMeetingId(e.target.value)}
          >
            <option value="all">All Meetings</option>
            {Array.from(new Set(tasks.map(t => t.meetingId).filter(Boolean))).map(id => {
              const m = meetings.find(x => x.id === id)
              return <option key={id} value={id}>{m ? m.title : 'Unknown Meeting'}</option>
            })}
          </select>
        </div>
        <Button variant="ghost" size="sm" onClick={handleCopySummary} className="text-violet-400 hover:bg-violet-500/10 hover:text-violet-300">
          Copy sprint summary
        </Button>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {COLUMNS.map(column => (
          <section
            key={column.status}
            className={`premium-glass flex min-h-[28rem] flex-col p-4 transition-all duration-200 ${dropTarget?.status === column.status && dropTarget.index === null ? 'border-primary/30 shadow-[0_0_0_1px_rgba(139,92,246,0.24)]' : ''}`}
            onDragOver={(event) => {
              event.preventDefault()
              setDropTarget({ status: column.status, index: null })
            }}
            onDrop={(event) => {
              event.preventDefault()
              handleDropToColumn(column.status)
            }}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <div className={`h-2.5 w-2.5 rounded-full bg-gradient-to-r ${column.accent}`} />
                  <h2 className="panel-title text-base font-semibold text-foreground">{column.title}</h2>
                  <Badge variant="secondary">{tasksByStatus[column.status].length}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{column.description}</p>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <AnimatePresence mode="popLayout">
                {tasksByStatus[column.status].map((task, index) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    dragging={draggingId === task.id}
                    highlighted={dropTarget?.status === column.status && dropTarget.index === index}
                    onDragStart={() => setDraggingId(task.id)}
                    onDragEnd={() => {
                      setDraggingId(null)
                      setDropTarget(null)
                    }}
                    onDragOver={(event) => {
                      event.preventDefault()
                      setDropTarget({ status: column.status, index })
                    }}
                    onDrop={(event) => {
                      event.preventDefault()
                      handleDropToCard(column.status, index)
                    }}
                    onSetStatus={status => setTaskStatus(task.id, status)}
                  />
                ))}
              </AnimatePresence>

              {tasksByStatus[column.status].length === 0 && (
                <div className="surface-subtle flex flex-1 items-center justify-center rounded-[1.4rem] border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
                  Drop task here.
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function TaskCard({
  task,
  dragging,
  highlighted,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onSetStatus,
}: {
  task: MOMTask
  dragging: boolean
  highlighted: boolean
  onDragStart: () => void
  onDragEnd: () => void
  onDragOver: (event: React.DragEvent<HTMLDivElement>) => void
  onDrop: (event: React.DragEvent<HTMLDivElement>) => void
  onSetStatus: (status: TaskStatus) => void
}) {
  const deleteTask = useTaskStore(s => s.deleteTask)
  const meetings = useMeetingStore(s => s.meetings)
  const isCompleted = task.status === 'completed'
  const meeting = task.meetingId ? meetings.find(m => m.id === task.meetingId) : null

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.98, y: 8 }}
      animate={{ opacity: dragging ? 0.6 : 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: -8, transition: { duration: 0.2 } }}
      transition={{ duration: 0.2 }}
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`group premium-card relative cursor-grab p-4 active:cursor-grabbing ${highlighted ? 'border-primary/30 shadow-[0_0_0_1px_rgba(139,92,246,0.22)]' : ''} ${isCompleted ? 'opacity-70' : ''}`}
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <button
            type="button"
            onClick={() => onSetStatus(isCompleted ? 'todo' : 'completed')}
            className="mt-0.5 shrink-0 text-muted-foreground transition-colors hover:text-violet-400"
            title={isCompleted ? 'Move back to To Do' : 'Mark done'}
          >
            {isCompleted ? <CheckCircle2 className="h-5 w-5 text-emerald-400" /> : task.status === 'in_progress' ? <LoaderCircle className="h-5 w-5 text-cyan-300" /> : <Circle className="h-5 w-5" />}
          </button>
          <div className="min-w-0">
            <p className={`text-[15px] font-medium leading-6 ${isCompleted ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
              {task.title}
            </p>
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1">
              {task.dueDate && (
                <p className={`flex items-center gap-1.5 text-xs ${isCompleted ? 'text-muted-foreground/60' : 'text-violet-300/90'}`}>
                  <Clock className="h-3.5 w-3.5" />
                  {formatDueDate(task.dueDate)}
                </p>
              )}
              {meeting && (
                <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground/60 font-medium bg-slate-100 dark:bg-white/5 px-1.5 py-0.5 rounded-md truncate max-w-[150px]" title={meeting.title}>
                  <Calendar className="h-3 w-3" />
                  {meeting.title}
                </p>
              )}
            </div>
          </div>
        </div>
        <GripVertical className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/60" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <QuickMoveButton active={task.status === 'todo'} onClick={() => onSetStatus('todo')}>To Do</QuickMoveButton>
          <QuickMoveButton active={task.status === 'in_progress'} onClick={() => onSetStatus('in_progress')}>Doing</QuickMoveButton>
          <QuickMoveButton active={task.status === 'completed'} onClick={() => onSetStatus('completed')}>Done</QuickMoveButton>
        </div>

        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => deleteTask(task.id)}
          className="opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-visible:opacity-100"
          title="Delete task"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </motion.div>
  )
}

function QuickMoveButton({
  active,
  children,
  onClick,
}: {
  active: boolean
  children: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all ${active ? 'bg-primary/16 text-primary' : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'}`}
    >
      {children}
    </button>
  )
}

function sortTasks(tasks: MOMTask[]) {
  return [...tasks].sort((a, b) => a.order - b.order || b.createdAt - a.createdAt)
}

function formatDueDate(value: string) {
  return new Date(value).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
