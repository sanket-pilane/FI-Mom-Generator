import { LucideIcon } from 'lucide-react'
import { Button } from './button'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
}

export function EmptyState({ icon: Icon, title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="flex min-h-[360px] flex-col items-center justify-center text-center p-8 premium-glass rounded-[2rem] border border-border/40 select-none relative overflow-hidden">
      {/* Dynamic background accents */}
      <div className="absolute -top-24 -left-24 w-48 h-48 bg-primary/5 rounded-full blur-[80px] pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-accent/5 rounded-full blur-[80px] pointer-events-none" />

      <div className="relative mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/8 border border-primary/15 text-primary shadow-[inset_0_2px_8px_rgba(139,92,246,0.06)]">
        <Icon className="h-6 w-6" />
      </div>

      <h3 className="text-base font-semibold tracking-tight text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-sm text-xs leading-5 text-muted-foreground">{description}</p>

      {actionLabel && onAction && (
        <Button onClick={onAction} className="mt-5 shadow-soft h-9 rounded-xl text-xs font-semibold px-4">
          {actionLabel}
        </Button>
      )}
    </div>
  )
}
