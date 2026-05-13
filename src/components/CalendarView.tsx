import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'

export interface CalendarItem {
  id: string
  date: Date
  title: string
  subtitle?: string
}

interface CalendarViewProps {
  items: CalendarItem[]
  cursor: Date
  onCursorChange: (date: Date) => void
  onItemClick: (id: string) => void
  emptyDayLabel?: string
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function CalendarView({ items, cursor, onCursorChange, onItemClick, emptyDayLabel }: CalendarViewProps) {
  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const [modalDate, setModalDate] = useState<Date | null>(null)

  const today = useMemo(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  }, [])

  const itemsByDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>()
    items.forEach(item => {
      const key = dayKey(item.date)
      const arr = map.get(key) ?? []
      arr.push(item)
      map.set(key, arr)
    })
    map.forEach(arr => arr.sort((a, b) => a.date.getTime() - b.date.getTime()))
    return map
  }, [items])

  const cells = useMemo(() => {
    const firstOfMonth = new Date(year, month, 1)
    const startWeekday = firstOfMonth.getDay()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const out: { date: Date; inMonth: boolean }[] = []

    for (let i = startWeekday - 1; i >= 0; i--) {
      out.push({ date: new Date(year, month, -i), inMonth: false })
    }
    for (let d = 1; d <= daysInMonth; d++) {
      out.push({ date: new Date(year, month, d), inMonth: true })
    }
    while (out.length < 42) {
      const last = out[out.length - 1].date
      out.push({ date: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1), inMonth: false })
    }
    return out
  }, [year, month])

  const monthLabel = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const modalItems = modalDate ? itemsByDay.get(dayKey(modalDate)) ?? [] : []

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-6 py-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => onCursorChange(new Date(year, month - 1, 1))}
            title="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <h2 className="min-w-[160px] text-center text-base font-semibold">{monthLabel}</h2>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => onCursorChange(new Date(year, month + 1, 1))}
            title="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const now = new Date()
            onCursorChange(new Date(now.getFullYear(), now.getMonth(), 1))
          }}
        >
          Today
        </Button>
      </div>

      <div className="grid grid-cols-7 border-b border-border bg-background">
        {WEEKDAYS.map(day => (
          <div key={day} className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {day}
          </div>
        ))}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="grid grid-cols-7 gap-px bg-border">
          {cells.map(({ date, inMonth }) => {
            const key = dayKey(date)
            const dayItems = itemsByDay.get(key) ?? []
            const isToday = date.getTime() === today.getTime()
            const visible = dayItems.slice(0, 3)
            const overflow = dayItems.length - visible.length

            return (
              <div
                key={key}
                onClick={() => setModalDate(date)}
                className={`flex min-h-[110px] cursor-pointer flex-col gap-1 bg-background p-1.5 transition-colors hover:bg-muted/40 ${
                  inMonth ? '' : 'opacity-40'
                }`}
              >
                <span
                  className={`self-start rounded-full px-1.5 py-0.5 text-xs font-semibold ${
                    isToday ? 'bg-primary text-primary-foreground' : 'text-foreground'
                  }`}
                >
                  {date.getDate()}
                </span>
                <div className="flex flex-col gap-1">
                  {visible.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={e => {
                        e.stopPropagation()
                        onItemClick(item.id)
                      }}
                      className="truncate rounded border-l-2 border-primary bg-primary/10 px-1.5 py-0.5 text-left text-[11px] font-medium text-foreground hover:bg-primary/20"
                      title={item.title}
                    >
                      {item.subtitle ? `${item.subtitle} ` : ''}{item.title}
                    </button>
                  ))}
                  {overflow > 0 && (
                    <span className="rounded px-1.5 py-0.5 text-left text-[11px] text-muted-foreground">
                      +{overflow} more
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </ScrollArea>

      {modalDate && (
        <DayItemsModal
          date={modalDate}
          items={modalItems}
          emptyLabel={emptyDayLabel}
          onClose={() => setModalDate(null)}
          onItemClick={id => {
            setModalDate(null)
            onItemClick(id)
          }}
        />
      )}
    </div>
  )
}

function DayItemsModal({
  date,
  items,
  emptyLabel,
  onClose,
  onItemClick,
}: {
  date: Date
  items: CalendarItem[]
  emptyLabel?: string
  onClose: () => void
  onItemClick: (id: string) => void
}) {
  const dateLabel = date.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-lg border border-border bg-card shadow-xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold">{dateLabel}</h3>
            <p className="text-xs text-muted-foreground">
              {items.length} {items.length === 1 ? 'item' : 'items'}
            </p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} title="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-2 p-4">
            {items.length === 0 && (
              <p className="text-center text-sm text-muted-foreground">
                {emptyLabel ?? 'Nothing scheduled.'}
              </p>
            )}
            {items.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => onItemClick(item.id)}
                className="w-full rounded-lg border border-border bg-background p-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/40"
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {item.subtitle && <span>{item.subtitle}</span>}
                </div>
                <div className="mt-0.5 text-sm font-medium">{item.title}</div>
              </button>
            ))}
          </div>
        </ScrollArea>
      </div>
    </div>
  )
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}
