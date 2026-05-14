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
  const hasItems = items.length > 0

  return (
    <div className="min-h-0 flex-1 overflow-hidden px-4 py-4 sm:px-6 sm:py-5">
      <div className="premium-glass flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
        <div className="glass flex flex-wrap items-center justify-between gap-3 border-b border-border/50 px-4 py-4 sm:px-5">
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

        <div className="grid grid-cols-7 border-b border-border/50 bg-background/30 px-2 sm:px-3">
          {WEEKDAYS.map(day => (
            <div key={day} className="px-1 py-3 text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              {day}
            </div>
          ))}
        </div>

        <ScrollArea className="min-h-0 flex-1">
          <div className="min-h-full px-2 pb-2 sm:px-3 sm:pb-3">
            <div className="grid min-h-full grid-cols-7 gap-2 sm:gap-3">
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
                className={`surface-subtle flex min-h-[120px] min-w-0 cursor-pointer flex-col gap-2 rounded-[1.35rem] p-2.5 transition-colors hover:bg-muted/24 sm:min-h-[132px] lg:min-h-[148px] ${
                  inMonth ? '' : 'opacity-40'
                }`}
              >
                <div className={`relative z-0 flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${
                  isToday ? 'bg-primary text-primary-foreground shadow-[0_0_12px_rgba(139,92,246,0.32)]' : 'text-foreground'
                }`}>
                  {date.getDate()}
                </div>
                <div className="relative z-10 mt-1 flex min-w-0 flex-1 flex-col gap-1.5">
                  {visible.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={e => {
                        e.stopPropagation()
                        onItemClick(item.id)
                      }}
                      className="origin-left truncate rounded-xl border border-primary/10 bg-primary/10 px-2.5 py-1.5 text-left text-[11px] font-medium text-foreground transition-transform hover:scale-[1.02] hover:bg-primary/16 hover:z-20 hover:shadow-soft"
                      title={item.title}
                    >
                      {item.subtitle ? `${item.subtitle} ` : ''}{item.title}
                    </button>
                  ))}
                  {overflow > 0 && (
                    <span className="mt-auto rounded px-1.5 py-0.5 text-left text-[11px] text-muted-foreground">
                      +{overflow} more
                    </span>
                  )}
                </div>
              </div>
            )
              })}
            </div>
            {!hasItems && (
              <div className="flex min-h-[12rem] items-center justify-center px-4 py-10 text-center text-sm text-muted-foreground">
                {emptyDayLabel ?? 'Nothing scheduled.'}
              </div>
            )}
          </div>
        </ScrollArea>
      </div>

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
      onClick={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden premium-card motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border/40 bg-card/50 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold tracking-tight">{dateLabel}</h3>
            <p className="text-xs font-medium text-muted-foreground/80 mt-0.5">
              {items.length} {items.length === 1 ? 'item' : 'items'}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} title="Close" className="h-8 w-8 rounded-full">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-3 p-5">
            {items.length === 0 && (
              <p className="text-center text-sm text-muted-foreground/80 py-8">
                {emptyLabel ?? 'Nothing scheduled.'}
              </p>
            )}
            {items.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => onItemClick(item.id)}
                className="group relative w-full overflow-hidden rounded-xl border border-border/50 bg-card/50 p-4 text-left transition-all duration-300 hover:bg-muted/30 shadow-hover-lift"
              >
                <div className="absolute left-0 top-0 h-full w-1 bg-primary opacity-50 transition-opacity group-hover:opacity-100" />
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground/80 pl-2">
                  {item.subtitle && <span>{item.subtitle}</span>}
                </div>
                <div className="mt-1 text-sm font-semibold text-foreground/90 pl-2">{item.title}</div>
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
